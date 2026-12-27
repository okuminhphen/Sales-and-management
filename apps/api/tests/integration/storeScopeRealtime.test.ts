import { randomUUID } from "node:crypto";
import { createServer, type Server as HttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import jwt from "jsonwebtoken";
import { QueryTypes, type Sequelize } from "sequelize";
import { io as openClient, type Socket } from "socket.io-client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { env } from "../../src/config/env.js";
import { createV2Sequelize } from "../../src/database/v2/connection.js";
import { runV2Migrations } from "../../src/database/v2/migrate.js";
import { createSalesV2Persistence } from "../../src/database/v2/models.js";
import type { V2Persistence } from "../../src/database/v2/persistence.js";
import { seedV2Database } from "../../src/database/v2/seed.js";
import { ConversationV2Service } from "../../src/modules/communication-ai/application/conversation-v2.service.js";
import { SequelizeConversationOpenV2Repository } from "../../src/modules/communication-ai/persistence/conversation-v2.repository.js";
import type { V2AccessContext } from "../../src/modules/identity-access/application/access-context.js";
import { SequelizeV2AccessContextRepository } from "../../src/modules/identity-access/persistence/v2-access-context.repository.js";
import { legacyStoreId } from "../../src/modules/stores/persistence/legacy-store.js";
import { logger } from "../../src/observability/logger.js";
import { signV2AccessToken } from "../../src/security/v2-access-token.js";
import { closeV2Socket, initV2Socket } from "../../src/socket-v2.js";
import { joinTestShop, openTestBuyer, openTestShop } from "./support/testShop.js";

type Side = { owner: V2AccessContext; buyer: V2AccessContext; conversation: string };
type Received = { conversationId: string; message: string };
const RECHECK_MS = 50;
const KICKED = "io server disconnect";

describe.skipIf(process.env.RUN_DATABASE_V2_TESTS !== "true")("Realtime connections of two shops on PostgreSQL", () => {
    let db: Sequelize;
    let persistence: V2Persistence;
    let http: HttpServer;
    let server: Awaited<ReturnType<typeof initV2Socket>>;
    let lan: string;
    /** One buyer in two shops. */
    let a: Side, b: Side;
    const clients: Socket[] = [];

    const insert = async (table: string, values: Record<string, unknown>): Promise<string> => {
        const columns = Object.keys(values);
        const [row] = await db.query<{ id: string }>(
            `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")}) RETURNING id`,
            { type: QueryTypes.SELECT, replacements: Object.values(values) });
        return row!.id;
    };
    const update = (sql: string, ...replacements: unknown[]) => db.query(sql, { replacements });
    const stamps = { created_at: new Date(), updated_at: new Date() };
    const claims = (accountId: string) => ({ version: 2 as const, accountId, customerId: null, employeeId: null,
        roleGrants: [{ roleCode: "CUSTOMER", scope: { type: "global" as const } }] });
    /** Resolves once the server accepted the connection and rejects with the reason it gave. */
    const connect = (accountId: string, auth: { storeId?: unknown; token?: string } = {}) => new Promise<Socket>((resolve, reject) => {
        const client = openClient(`http://127.0.0.1:${(http.address() as AddressInfo).port}`, {
            auth: { token: signV2AccessToken(claims(accountId)), ...auth }, transports: ["websocket"], forceNew: true });
        clients.push(client);
        client.once("connect", () => resolve(client));
        client.once("connect_error", reject);
    });
    const refusal = (accountId: string, storeId: unknown) => connect(accountId, { storeId }).then(() => "accepted", (error: Error) => error.message);
    const inbox = (client: Socket) => {
        const received: Received[] = [];
        client.on("newMessage", (message: Received) => received.push({ conversationId: message.conversationId, message: message.message }));
        return received;
    };
    /** The error of a command the server must refuse. */
    const refused = (client: Socket, event: string, payload: unknown) => new Promise<string>((resolve) => {
        client.once("socketError", (error: { code: string }) => resolve(error.code));
        client.emit(event, payload);
    });
    const ended = (client: Socket) => new Promise<string>((resolve) => client.once("disconnect", resolve));
    const rooms = () => [...server.sockets.adapter.rooms.keys()].filter((room) => !server.sockets.sockets.has(room));
    const join = async (client: Socket, side: Side) => {
        client.emit("join", side.conversation);
        await vi.waitFor(() => expect(rooms()).toContain(`store:${side.owner.storeId}:conversation:${side.conversation}`));
    };
    const hire = async (accountId: string, side: Side) => {
        const { storeId } = side.owner;
        const branch = await insert("branches", { store_id: storeId, code: "KHO", name: "Kho", address: "1", ...stamps });
        await update(`INSERT INTO account_roles (account_id, role_id, scope_type, scope_key, store_id, branch_id, assigned_at)
            SELECT ?, id, 'branch', ?, ?, ?, statement_timestamp() FROM roles WHERE code = 'BRANCH_MANAGER'`, accountId, `BRANCH:${branch}`, storeId, branch);
        return insert("employees", { store_id: storeId, account_id: accountId, branch_id: branch, code: "NV", full_name: "An", ...stamps });
    };
    const messages = async (conversation: string) => Number((await db.query<{ n: string }>(
        "SELECT COUNT(*) AS n FROM messages WHERE conversation_id = ?", { type: QueryTypes.SELECT, replacements: [conversation] }))[0]!.n);
    const order = async (side: Side) => {
        const branch = await insert("branches", { store_id: side.owner.storeId, code: randomUUID().slice(0, 13).toUpperCase(), name: "Quầy", address: "1", ...stamps });
        return insert("orders", { store_id: side.owner.storeId, code: randomUUID(), checkout_key: randomUUID(), customer_id: side.buyer.customerId,
            fulfillment_branch_id: branch, channel: "online", fulfillment_type: "store_pickup", subtotal_amount: "1.0000",
            total_amount: "1.0000", placed_at: new Date(), ...stamps });
    };

    /** Keeps the next round waiting for the database, until the returned function is called. */
    const holdRound = async () => {
        let release!: () => void;
        const slow = new Promise<null>((resolve) => { release = () => resolve(null); });
        const lookup = vi.spyOn(SequelizeV2AccessContextRepository.prototype, "findActiveByAccountId").mockReturnValueOnce(slow);
        await vi.waitFor(() => expect(lookup.mock.results.some(({ value }) => value === slow)).toBe(true));
        return release;
    };

    beforeAll(async () => {
        const target = env.V2_MIGRATIONS_TARGET_DATABASE;
        if (!target?.endsWith("_test")) throw new Error("Requires an isolated test database.");
        await runV2Migrations("up");
        db = createV2Sequelize(target);
        persistence = createSalesV2Persistence(db);
        await seedV2Database(db, { email: `realtime-admin-${randomUUID()}@example.test`, password: "scope-admin-password-123" });
        http = createServer();
        server = await initV2Socket(http, persistence, undefined, { recheckMs: RECHECK_MS });
        await new Promise<void>((resolve) => http.listen(0, "127.0.0.1", resolve));
    }, 60_000);
    beforeEach(async () => {
        lan = await openTestBuyer(persistence);
        const opening = new ConversationV2Service({ repository: new SequelizeConversationOpenV2Repository(persistence) });
        const open = async (): Promise<Side> => {
            const owner = await openTestShop(persistence);
            const buyer = await joinTestShop(persistence, lan, owner.storeId);
            const opened = await opening.openOwn(buyer);
            if (opened.kind !== "conversation") throw new Error(`Fixture failed: ${opened.kind}`);
            return { owner, buyer, conversation: opened.conversation.id };
        };
        a = await open();
        b = await open();
    }, 30_000);
    afterEach(() => {
        vi.restoreAllMocks();
        for (const client of clients.splice(0)) client.disconnect();
    });
    afterAll(async () => {
        await closeV2Socket();
        await db?.close();
    });

    it("delivers a message only to the connections of its shop", async () => {
        const [here, otherTab, there] = await Promise.all([a, a, b].map(({ owner }) => connect(lan, { storeId: owner.storeId })));
        const [mine, copy, theirs] = [here!, otherTab!, there!].map(inbox);
        await join(here!, a); await join(there!, b);
        otherTab!.emit("join", a.conversation);
        await vi.waitFor(() => expect(server.sockets.adapter.rooms.get(`store:${a.owner.storeId}:conversation:${a.conversation}`)?.size).toBe(2));

        here!.emit("sendMessage", { conversationId: a.conversation, message: "Chào Mây" });
        await vi.waitFor(() => expect([mine, copy]).toEqual(Array(2).fill([{ conversationId: a.conversation, message: "Chào Mây" }])));
        there!.emit("sendMessage", { conversationId: b.conversation, message: "Chào Nếp" });
        await vi.waitFor(() => expect(theirs).toEqual([{ conversationId: b.conversation, message: "Chào Nếp" }]));
        expect(mine).toHaveLength(1);
    });

    it("answers for another shop's conversation and order as if they did not exist", async () => {
        const here = await connect(lan, { storeId: a.owner.storeId });
        const [mine, theirs] = [await order(a), await order(b)];
        expect(await refused(here, "join", b.conversation)).toBe("FORBIDDEN_CONVERSATION");
        expect(await refused(here, "joinPayment", theirs)).toBe("FORBIDDEN_ORDER");
        expect(await refused(here, "sendMessage", { conversationId: b.conversation, message: "Hi" })).toBe("MESSAGE_REJECTED");
        expect(await messages(b.conversation)).toBe(0);
        expect(rooms()).toEqual([]);

        here.emit("joinPayment", mine);
        await vi.waitFor(() => expect(rooms()).toEqual([`store:${a.owner.storeId}:order:${mine}`]));
        here.emit("leavePayment", mine);
        await vi.waitFor(() => expect(rooms()).toEqual([]));
        await join(here, a);
        here.emit("leave", a.conversation);
        await vi.waitFor(() => expect(rooms()).toEqual([]));
    });

    it("accepts only a shop the account can use, and happyshop when none is named", async () => {
        const stranger = await openTestShop(persistence);
        expect(await refusal(lan, stranger.storeId)).toBe("UNAUTHORIZED");
        const expired = jwt.sign(claims(lan), env.JWT_SECRET, { algorithm: "HS256", expiresIn: -1,
            issuer: "sales-and-management-api", audience: "sales-and-management-web" });
        await expect(connect(lan, { storeId: a.owner.storeId, token: expired })).rejects.toThrow("UNAUTHORIZED");
        await expect(connect(lan, { storeId: a.owner.storeId, token: "forged" })).rejects.toThrow("UNAUTHORIZED");
        // The buyer role is not tied to a shop, so without a customer profile there is nothing to connect to.
        expect(await refusal(lan, undefined)).toBe("UNAUTHORIZED");
        const happyshop = await legacyStoreId(persistence);
        await joinTestShop(persistence, lan, happyshop);
        await connect(lan);
        expect([...server.sockets.sockets.values()].at(-1)!.data.context.storeId).toBe(happyshop);
        // Naming a shop badly is not the same as naming none.
        for (const storeId of ["9223372036854775807", "happyshop", "", null, 0, {}]) expect(await refusal(lan, storeId)).toBe("UNAUTHORIZED");
    });

    it("disconnects a customer whose profile in one shop was closed, and only there", async () => {
        const [here, there] = [await connect(lan, { storeId: a.owner.storeId }), await connect(lan, { storeId: b.owner.storeId })];
        await join(here, a); await join(there, b);
        const theirs = inbox(there), reason = ended(here);
        await update("UPDATE customers SET status = 'inactive' WHERE id = ?", a.buyer.customerId);
        expect(await reason).toBe(KICKED);
        expect(rooms()).toEqual([`store:${b.owner.storeId}:conversation:${b.conversation}`]);
        expect(await refusal(lan, a.owner.storeId)).toBe("UNAUTHORIZED");
        there.emit("sendMessage", { conversationId: b.conversation, message: "Vẫn chạy" });
        await vi.waitFor(() => expect(theirs).toHaveLength(1));
    });

    it("ends a connection that lost part of its access and lets it return with the rest", async () => {
        const employee = await hire(lan, a);
        const here = await connect(lan, { storeId: a.owner.storeId });
        await join(here, a);
        const dismissed = ended(here), log = vi.spyOn(logger, "info");
        await update("UPDATE employees SET status = 'inactive' WHERE id = ?", employee);
        expect(await dismissed).toBe(KICKED);
        expect(log).toHaveBeenCalledWith("socket.ended", { accountId: lan, storeId: a.owner.storeId, reason: "access_changed" });
        // The client library leaves this to the page.
        expect(here.active).toBe(false);
        const back = new Promise<void>((resolve) => here.once("connect", resolve));
        here.connect();
        await back;
        await join(here, a);

        await update("UPDATE employees SET status = 'active' WHERE id = ?", employee);
        const staffAndBuyer = await connect(lan, { storeId: a.owner.storeId });
        await join(staffAndBuyer, a);
        const closed = ended(staffAndBuyer);
        await update("UPDATE customers SET status = 'inactive' WHERE id = ?", a.buyer.customerId);
        expect(await closed).toBe(KICKED);
        expect(rooms()).toEqual([]);
    });

    it("refuses every command from the moment access is lost, before the next round", async () => {
        const here = await connect(lan, { storeId: a.owner.storeId });
        const release = await holdRound();
        await update("UPDATE customers SET status = 'inactive' WHERE id = ?", a.buyer.customerId);
        expect(await refused(here, "join", a.conversation)).toBe("FORBIDDEN_CONVERSATION");
        expect(await refused(here, "joinPayment", await order(a))).toBe("FORBIDDEN_ORDER");
        expect(await refused(here, "sendMessage", { conversationId: a.conversation, message: "Hi" })).toBe("MESSAGE_REJECTED");
        expect([here.connected, rooms(), await messages(a.conversation)]).toEqual([true, [], 0]);
        release();
    });

    it("disconnects a locked account everywhere, a dismissed employee and a former owner", async () => {
        const staff = await openTestBuyer(persistence);
        const employee = await hire(staff, a);
        const at = (accountId: string, side: Side) => connect(accountId, { storeId: side.owner.storeId });

        const dismissed = ended(await at(staff, a));
        await update("UPDATE employees SET status = 'inactive' WHERE id = ?", employee);
        expect(await dismissed).toBe(KICKED);

        const replaced = ended(await at(a.owner.accountId, a));
        await update("UPDATE stores SET owner_account_id = ? WHERE id = ?", staff, a.owner.storeId);
        expect(await replaced).toBe(KICKED);

        const locked = [ended(await at(lan, a)), ended(await at(lan, b))];
        await update("UPDATE accounts SET status = 'locked' WHERE id = ?", lan);
        expect(await Promise.all(locked)).toEqual([KICKED, KICKED]);
    });

    it("disconnects a session that expired, also while the database is unavailable", async () => {
        const session = () => jwt.sign(claims(lan), env.JWT_SECRET, { algorithm: "HS256", expiresIn: 3,
            issuer: "sales-and-management-api", audience: "sales-and-management-web" });
        const lasting = await connect(lan, { storeId: a.owner.storeId });
        const short = await connect(lan, { storeId: a.owner.storeId, token: session() });
        const notified = vi.fn();
        short.once("session_expired", notified);
        const expiring = ended(short);
        await connect(a.owner.accountId, { storeId: a.owner.storeId });
        const log = vi.spyOn(logger, "error").mockReturnValue(undefined), info = vi.spyOn(logger, "info");
        const lookup = vi.spyOn(SequelizeV2AccessContextRepository.prototype, "findActiveByAccountId").mockRejectedValue(new Error("down"));
        expect(await expiring).toBe(KICKED);
        expect(notified).toHaveBeenCalledOnce();
        expect(info).toHaveBeenCalledWith("socket.ended", { accountId: lan, storeId: a.owner.storeId, reason: "session_expired" });
        expect(log).toHaveBeenLastCalledWith("socket.recheck_failed", { error: new Error("down"), connections: 2 });
        expect(lookup.mock.calls.length).toBeGreaterThan(3);
        // An outage hides whether access was revoked. Nobody is thrown out for it, and nobody new comes in.
        expect(lasting.connected).toBe(true);
        expect(await refusal(lan, a.owner.storeId)).toBe("AUTHORIZATION_UNAVAILABLE");
        lookup.mockRestore();
        const reason = ended(lasting);
        await update("UPDATE accounts SET status = 'locked' WHERE id = ?", lan);
        expect(await reason).toBe(KICKED);
    });

    it("reads the access of an account once per round and never runs two rounds at a time", async () => {
        for (const accountId of [lan, lan, a.owner.accountId]) await connect(accountId, { storeId: a.owner.storeId });
        const lookup = vi.spyOn(SequelizeV2AccessContextRepository.prototype, "findActiveByAccountId");
        await vi.waitFor(() => expect(lookup.mock.calls.length).toBeGreaterThan(6));
        const accounts = lookup.mock.calls.map(([accountId]) => accountId);
        expect(accounts.filter((account, index) => account === accounts[index + 1])).toEqual([]);

        const release = await holdRound();
        const running = lookup.mock.calls.length;
        await new Promise((resolve) => setTimeout(resolve, RECHECK_MS * 4));
        expect(lookup.mock.calls.length).toBe(running);
        release();
    });
});
