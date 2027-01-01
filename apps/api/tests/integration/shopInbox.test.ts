import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { Express, RequestHandler } from "express";
import { QueryTypes } from "sequelize";
import { io } from "socket.io-client";
import request from "supertest";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { createV2Sequelize } from "../../src/database/v2/connection.js";
import { runV2Migrations } from "../../src/database/v2/migrate.js";
import { createSalesV2Persistence } from "../../src/database/v2/models.js";
import type { V2Persistence } from "../../src/database/v2/persistence.js";
import { seedV2Database } from "../../src/database/v2/seed.js";
import type { V2AccessContext } from "../../src/modules/identity-access/application/access-context.js";
import { logger } from "../../src/observability/logger.js";
import { createApiV2Router } from "../../src/routes/api-v2.js";
import { signV2AccessToken } from "../../src/security/v2-access-token.js";
import { closeV2Socket, initV2Socket } from "../../src/socket-v2.js";
import { isolatedShopDb } from "./support/isolatedShopDb.js";
import { hireTestStaff, joinTestShop, openTestBuyer, openTestShop, publishTestShop } from "./support/testShop.js";

vi.mock("../../src/middlewares/rateLimit.js", () => {
    const pass: RequestHandler = (_req, _res, next) => next();
    return { rateLimit: () => pass, defaultClientIpKey: () => "test" };
});

const enabled = process.env.RUN_DATABASE_V2_TESTS === "true";
const appOf = (persistence: V2Persistence) => createApp({ apiRouter: createApiV2Router({
    persistence, mediaProvider: { upload: vi.fn(), delete: vi.fn() },
}) });
const token = (accountId: string) => signV2AccessToken({ version: 2, accountId, customerId: null, employeeId: null,
    roleGrants: [{ roleCode: "CUSTOMER", scope: { type: "global" } }] });
const office = (app: Express, owner: V2AccessContext, accountId = owner.accountId) => {
    const root = `/api/v1/stores/${owner.storeId}/conversations`;
    const auth = "Bearer " + token(accountId);
    return {
        list: (query = {}) => request(app).get(root).set("Authorization", auth).query(query),
        count: () => request(app).get(root + "/count").set("Authorization", auth),
        history: (id: string, query = {}) => request(app).get(root + "/" + id + "/messages").set("Authorization", auth).query(query),
        send: (id: string, content: string, seenSeq?: string, clientMessageId: string = randomUUID()) =>
            request(app).post(root + "/" + id + "/messages").set("Authorization", auth).send({ clientMessageId, content, seenSeq }),
        handled: (id: string, seq: string) => request(app).put(root + "/" + id + "/handled").set("Authorization", auth).send({ seq }),
    };
};
const open = async (app: Express, p: V2Persistence, owner: V2AccessContext, accountId: string) => {
    const buyer = await joinTestShop(p, accountId, owner.storeId);
    const root = "/api/v1/shops/" + await publishTestShop(p, owner.storeId);
    const auth = "Bearer " + token(accountId);
    const id: string = (await request(app).post(root + "/conversation/create").set("Authorization", auth).send({}).expect(200)).body.DT.id;
    return { id, buyer, root, auth, say: (message: string) => request(app).post(root + "/message/send/" + id)
        .set("Authorization", auth).send({ clientMessageId: randomUUID(), message }).expect(200) };
};
const data = async (call: request.Test, status = 200) => (await call.expect(status)).body.data;
const error = async (call: request.Test, status: number, code: string) => expect((await call.expect(status)).body.error.code).toBe(code);

beforeAll(async () => {
    if (!enabled) return;
    if (!env.V2_MIGRATIONS_TARGET_DATABASE?.endsWith("_test")) throw new Error("Requires an isolated test database.");
    await runV2Migrations("up");
}, 60_000);

describe.skipIf(!enabled)("Shop inbox on PostgreSQL", () => {
    let fx: Awaited<ReturnType<typeof isolatedShopDb>>, owner: V2AccessContext, app: Express;
    let api: ReturnType<typeof office>, chat: Awaited<ReturnType<typeof open>>, admin: string;
    const sql = (query: string, ...replacements: string[]) => fx.db.query(query, { replacements, type: QueryTypes.SELECT });
    beforeEach(async () => {
        fx = await isolatedShopDb();
        const email = randomUUID() + "@example.test";
        await seedV2Database(fx.db, { email, password: randomUUID() });
        admin = (await sql("SELECT id FROM accounts WHERE email = ?", email) as { id: string }[])[0]!.id;
        owner = await openTestShop(fx.persistence);
        app = appOf(fx.persistence);
        api = office(app, owner);
        chat = await open(app, fx.persistence, owner, await openTestBuyer(fx.persistence));
    }, 30_000);
    afterEach(async () => { vi.restoreAllMocks(); await fx?.rollback(); });

    it("requires a store or platform grant, even for branch staff with the same permission", async () => {
        await chat.say("Chào");
        await request(app).get("/api/v1/conversations").expect(401);
        await request(app).get("/api/v1/conversations").set("Authorization", "Bearer " + token(admin)).expect(200);
        await request(app).get(chat.root + "/conversations").set("Authorization", chat.auth).expect(403);
        const { storeId } = owner;
        const [branch] = await sql("INSERT INTO branches (store_id, code, name, address, created_at, updated_at) VALUES (?, 'Q1', 'Kho', '1', now(), now()) RETURNING id", storeId) as { id: string }[];
        await sql(`INSERT INTO role_permissions (role_id, permission_id, created_at) SELECT r.id,p.id,now() FROM roles r CROSS JOIN permissions p
            WHERE r.code='BRANCH_MANAGER' AND p.code='conversation.manage.branch' ON CONFLICT DO NOTHING`);
        for (const roleCode of ["SALES_STAFF", "INVENTORY_STAFF", "BRANCH_MANAGER"]) {
            const employee = await openTestBuyer(fx.persistence);
            await hireTestStaff(fx.persistence, employee, { storeId, branchId: branch!.id, roleCode });
            const staff = office(app, owner, employee);
            for (const call of [staff.count(), staff.list(), staff.history(chat.id), staff.send(chat.id, "Hi"), staff.handled(chat.id, "1")])
                await error(call, 403, "FORBIDDEN");
            if (roleCode === "BRANCH_MANAGER") {
                await sql("UPDATE account_roles SET scope_type='store', scope_key=?, branch_id=NULL WHERE store_id=? AND account_id=?", "STORE:" + storeId, storeId, employee);
                expect(await data(staff.count())).toEqual({ needsReply: 1 });
                expect(await data(staff.send(chat.id, "Chào chị", "1"), 201)).toMatchObject({ senderType: "staff", senderName: "An" });
            }
        }
    });

    it("hides empty conversations and isolates the same customer's name, history and mutations by shop", async () => {
        expect(await data(api.list())).toEqual({ conversations: [], nextCursor: null });
        expect(await data(api.count())).toEqual({ needsReply: 0 });
        const other = await openTestShop(fx.persistence);
        const there = await open(app, fx.persistence, other, chat.buyer.accountId);
        await sql("UPDATE customers SET full_name='Hoa' WHERE store_id=? AND id=?", other.storeId, there.buyer.customerId!);
        await there.say("Kín"); await chat.say("Xin chào");
        for (const call of [api.history(there.id), api.handled(there.id, "1"), api.send(there.id, "Sai")])
            await error(call, 404, "CONVERSATION_NOT_FOUND");
        expect(await data(api.list({ q: "Hoa" }))).toEqual({ conversations: [], nextCursor: null });
        expect(await data(api.list({ q: "lAN", filter: "needs_reply", limit: 100 }))).toEqual({ conversations: [{
            id: chat.id, customer: { id: chat.buyer.customerId, name: "Lan" }, needsReply: true,
            lastMessage: { seq: "1", senderType: "customer", preview: "Xin chào", createdAt: expect.any(String) },
        }], nextCursor: null });
        expect((await data(office(app, other).list())).conversations).toMatchObject([{ customer: { name: "Hoa" }, needsReply: true }]);
    });

    it("returns plain text only, ignores replays and keeps the handled sequence monotonic", async () => {
        const log = vi.spyOn(logger, "info");
        const content = "<b>Xin chào</b>", key = randomUUID();
        await chat.say("Chào");
        const reply = await data(api.send(chat.id, content, "1", key), 201);
        expect(reply).toEqual({ id: expect.any(String), seq: "2", senderType: "staff", senderName: null, content, createdAt: expect.any(String) });
        expect(await data(api.count())).toEqual({ needsReply: 0 });
        await chat.say("Còn hàng?");
        expect(await data(api.send(chat.id, content, "1", key))).toEqual(reply);
        await error(api.send(chat.id, "Khác", "1", key), 409, "MESSAGE_DEDUPLICATION_CONFLICT");
        expect((await data(api.handled(chat.id, "1"))).needsReply).toBe(true);
        expect(await data(api.count())).toEqual({ needsReply: 1 });
        await api.handled(chat.id, "4").expect(400);
        expect((await data(api.handled(chat.id, "3"))).needsReply).toBe(false);
        expect((await data(api.handled(chat.id, "1"))).needsReply).toBe(false);
        expect((await data(api.list())).conversations).toEqual([]);
        expect((await data(api.list({ filter: "all" }))).conversations).toHaveLength(1);
        const history = await data(api.history(chat.id));
        expect(history.messages[1]).toEqual(reply);
        expect(history.messages[0]).toEqual({ id: expect.any(String), seq: "1", content: "Chào", senderName: null, senderType: "customer", createdAt: expect.any(String) });
        expect(await sql("SELECT status, reply_mode, assigned_account_id, staff_handled_seq FROM conversations WHERE store_id=? AND id=?", owner.storeId, chat.id))
            .toEqual([{ status: "open", reply_mode: "bot", assigned_account_id: null, staff_handled_seq: "3" }]);
        expect(JSON.stringify(log.mock.calls)).not.toContain(content);
    });

    it("keeps unseen customer messages pending even without seenSeq", async () => {
        await chat.say("Một"); await chat.say("Hai");
        await api.send(chat.id, "A", "1").expect(201);
        await api.send(chat.id, "B").expect(201);
        expect(await data(api.count())).toEqual({ needsReply: 1 });
        await api.send(chat.id, "C", "2").expect(201);
        expect(await data(api.count())).toEqual({ needsReply: 0 });
    });

    it("keeps history available for locked customers and closed conversations", async () => {
        await chat.say("Chào");
        await sql("UPDATE accounts SET status='locked' WHERE id=?", chat.buyer.accountId);
        const blocked = async () => {
            expect((await data(api.history(chat.id))).messages).toHaveLength(1);
            await error(api.send(chat.id, "Hi", "1"), 409, "CONVERSATION_NOT_SENDABLE");
        };
        await blocked();
        await sql("UPDATE accounts SET status='active' WHERE id=?", chat.buyer.accountId);
        await sql("UPDATE customers SET status='inactive' WHERE store_id=? AND id=?", owner.storeId, chat.buyer.customerId!);
        await blocked();
        await sql("UPDATE customers SET status='active' WHERE store_id=? AND id=?", owner.storeId, chat.buyer.customerId!);
        await sql("UPDATE conversations SET status='closed', reply_mode='paused', closed_at=now() WHERE store_id=? AND id=?", owner.storeId, chat.id);
        await blocked();
    });

    it("pages by (time,id) and seq while newer conversations and messages arrive", async () => {
        const more = async () => open(app, fx.persistence, owner, await openTestBuyer(fx.persistence));
        await chat.say("1"); await chat.say("2"); await chat.say("3");
        const second = await more(); await second.say("B");
        const first = await data(api.list({ limit: 1, before: "", q: "" }));
        expect(first.conversations[0].id).toBe(second.id);
        const third = await more(); await third.say("C");
        expect((await data(api.list({ limit: 1, before: first.nextCursor }))).conversations.map(row => row.id)).toEqual([chat.id]);
        const recent = await data(api.history(chat.id, { beforeSeq: "", limit: 2 }));
        expect(recent.messages.map(row => row.seq)).toEqual(["2", "3"]);
        expect(recent.nextBeforeSeq).toBe("2");
        await chat.say("4");
        const older = await data(api.history(chat.id, { beforeSeq: recent.nextBeforeSeq, limit: 2 }));
        expect(older.messages.map(row => row.seq)).toEqual(["1"]);
        expect(older.nextBeforeSeq).toBeNull();
    });

    it("rejects invalid cursors, limits, extra fields, content and future seenSeq", async () => {
        await chat.say("Hi");
        for (const query of [{ limit: 0 }, { limit: 101 }, { before: "bad" }, { filter: "open" }, { storeId: "1" }])
            await api.list(query).expect(400);
        for (const call of [api.history(chat.id, { beforeSeq: "-1" }), api.send(chat.id, "  "), api.send(chat.id, "x".repeat(5001)),
            api.send(chat.id, "Hi", "2"), api.handled(chat.id, "9223372036854775808")]) await call.expect(400);
    });
});

describe.skipIf(!enabled)("Committed shop and customer messages", () => {
    it("serializes two staff, preserves a racing customer message and broadcasts once after commit", async () => {
        const db = createV2Sequelize(env.V2_MIGRATIONS_TARGET_DATABASE!);
        const p = createSalesV2Persistence(db);
        const sql = (query: string, ...replacements: string[]) => db.query<{ id: string }>(query, { replacements, type: QueryTypes.SELECT });
        const http = createServer();
        const server = await initV2Socket(http, p);
        await new Promise<void>(resolve => http.listen(0, "127.0.0.1", resolve));
        const owner = await openTestShop(p);
        const { storeId, accountId } = owner;
        const role = "HELP_" + randomUUID().slice(0, 8).toUpperCase();
        const employee = await openTestBuyer(p);
        const client = io(`http://127.0.0.1:${(http.address() as AddressInfo).port}`, {
            auth: { token: token(accountId), storeId }, transports: ["websocket"], autoConnect: false });
        let permission: string | undefined;
        try {
            permission = (await sql(`INSERT INTO permissions (code, created_at, updated_at) VALUES ('conversation.manage.branch',now(),now())
                ON CONFLICT (code) DO NOTHING RETURNING id`))[0]?.id;
            await sql("INSERT INTO roles (code,name,created_at,updated_at) VALUES (?, ?, now(), now())", role, role);
            await sql(`INSERT INTO role_permissions (role_id,permission_id,created_at) SELECT r.id,p.id,now() FROM roles r CROSS JOIN permissions p
                WHERE r.code=? AND p.code='conversation.manage.branch'`, role);
            const [branch] = await sql("INSERT INTO branches (store_id, code, name, address, created_at, updated_at) VALUES (?, 'B', 'Kho', '1', now(), now()) RETURNING id", storeId);
            await hireTestStaff(p, employee, { storeId, branchId: branch!.id, roleCode: role });
            await sql("UPDATE account_roles SET scope_type='store', scope_key=?, branch_id=NULL WHERE store_id=? AND account_id=?", "STORE:" + storeId, storeId, employee);
            const app = appOf(p), a = office(app, owner), b = office(app, owner, employee);
            const chat = await open(app, p, owner, accountId);
            await chat.say("Cần tư vấn");
            const received: { seq: string; senderType: string; message: string }[] = [];
            client.on("newMessage", message => received.push(message));
            client.connect().emit("join", chat.id);
            await vi.waitFor(() => expect(server.sockets.adapter.rooms.has(`store:${storeId}:conversation:${chat.id}`)).toBe(true), { timeout: 5000 });
            const key = randomUUID();
            const pair = await Promise.all([data(a.send(chat.id, "Chào", "1", key), 201), data(b.send(chat.id, "Xin chào", "1"), 201)]);
            expect(pair.map(m => m.seq).sort()).toEqual(["2", "3"]);
            expect(await data(a.send(chat.id, "Chào", "1", key))).toEqual(pair[0]);
            await vi.waitFor(() => expect(received).toHaveLength(2));
            expect(received).toContainEqual(expect.objectContaining({ senderType: "staff", message: "Chào", seq: pair[0].seq }));
            expect(await data(a.count())).toEqual({ needsReply: 0 });
            await Promise.all([chat.say("Tin mới"), b.send(chat.id, "Vâng", "3").expect(201)]);
            expect(await data(a.count())).toEqual({ needsReply: 1 });
            expect((await data(a.history(chat.id))).messages.map(m => m.seq)).toEqual(["1","2","3","4","5"]);
            await vi.waitFor(() => expect(received).toHaveLength(4));
            expect(received.filter(m => m.message === "Chào")).toHaveLength(1);
        } finally {
            client.disconnect();
            await closeV2Socket();
            try {
                await sql("DELETE FROM account_roles WHERE account_id=?", employee);
                await sql("DELETE FROM role_permissions WHERE role_id IN (SELECT id FROM roles WHERE code=?)", role);
                await sql("DELETE FROM roles WHERE code=?", role);
                if (permission) await sql("DELETE FROM permissions WHERE id=?", permission);
                for (const table of ["messages", "conversation_events", "conversations", "customers", "employees", "branches",
                    "outbox_events", "store_commands", "storefronts", "storefront_revisions", "categories"])
                    await sql(`DELETE FROM ${table} WHERE store_id=?`, storeId);
                await sql("DELETE FROM stores WHERE id=?", storeId);
                await sql("DELETE FROM accounts WHERE id IN (?,?)", accountId, employee);
            } finally { await db.close(); }
        }
    }, 60_000);
});
