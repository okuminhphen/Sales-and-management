import { randomUUID } from "node:crypto";
import type { Express, RequestHandler } from "express";
import { QueryTypes, type Sequelize } from "sequelize";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { createV2Sequelize } from "../../src/database/v2/connection.js";
import { runV2Migrations } from "../../src/database/v2/migrate.js";
import { createSalesV2Persistence } from "../../src/database/v2/models.js";
import type { V2Persistence } from "../../src/database/v2/persistence.js";
import { seedV2Database } from "../../src/database/v2/seed.js";
import type { CatalogMediaProvider } from "../../src/modules/catalog/application/catalog-media-provider.js";
import type { V2AccessContext } from "../../src/modules/identity-access/application/access-context.js";
import { bcryptPasswordHasher } from "../../src/modules/identity-access/application/password-hasher.js";
import { legacyStoreId } from "../../src/modules/stores/persistence/legacy-store.js";
import { createApiV2Router } from "../../src/routes/api-v2.js";
import { signV2AccessToken } from "../../src/security/v2-access-token.js";
import { serializeEntityId } from "../../src/shared/contracts/database-scalars.js";
import { hireTestStaff, joinTestShop, openTestBuyer, openTestShop, publishTestShop, stockTestShop,
    type StockedShop } from "./support/testShop.js";

// The login limit needs Redis and has its own tests.
vi.mock("../../src/middlewares/rateLimit.js", () => {
    const pass: RequestHandler = (_request, _response, next) => next();
    return { rateLimit: () => pass, defaultClientIpKey: () => "test" };
});

type Side = { owner: V2AccessContext; email: string; shop: StockedShop };
const password = "minh-password-123";
const adminPassword = "scope-admin-password-123";
const unknownStore = "9223372036854775807";
const refused = { error: { code: "UNAUTHENTICATED", message: "Authentication required" } };

describe.skipIf(process.env.RUN_DATABASE_V2_TESTS !== "true")("The back offices of two draft shops on PostgreSQL", () => {
    let db: Sequelize;
    let persistence: V2Persistence;
    let app: Express;
    let happyshop: string, adminId: string, adminEmail: string, size: string, passwordHash: string;
    /** Neither shop is published. */
    let a: Side, b: Side;

    const rows = <T extends object>(sql: string, replacements: unknown[] = []) =>
        db.query<T>(sql, { type: QueryTypes.SELECT, replacements });
    const run = (sql: string, replacements: unknown[] = []) => db.query(sql, { replacements });
    const emailOf = async (accountId: string) =>
        (await rows<{ email: string }>("SELECT email FROM accounts WHERE id = ?", [accountId]))[0]!.email;
    const at = (storeId: string, path = "") => `/api/v1/stores/${storeId}${path}`;
    const bearer = (accountId: string) => `Bearer ${signV2AccessToken({ version: 2, accountId: serializeEntityId(accountId),
        customerId: null, employeeId: null, roleGrants: [{ roleCode: "CUSTOMER", scope: { type: "global" } }] })}`;
    const as = (accountId: string, test: request.Test) => test.set("Authorization", bearer(accountId));
    const signIn = (base: string, username: string, secret = password) =>
        request(app).post(`${base}/admin/login`).send({ username, password: secret });
    const ids = (body: { DT: { id: string }[] }) => body.DT.map(({ id }) => id);

    beforeAll(async () => {
        const target = env.V2_MIGRATIONS_TARGET_DATABASE;
        if (!target?.endsWith("_test")) throw new Error("Requires an isolated test database.");
        await runV2Migrations("up");
        db = createV2Sequelize(target);
        persistence = createSalesV2Persistence(db);
        adminEmail = `office-admin-${randomUUID()}@example.test`;
        await seedV2Database(db, { email: adminEmail, password: adminPassword });
        adminId = (await rows<{ id: string }>("SELECT id FROM accounts WHERE email = ?", [adminEmail]))[0]!.id;
        happyshop = await legacyStoreId(persistence);
        size = (await rows<{ id: string }>(`INSERT INTO sizes (name, created_at, updated_at)
            VALUES (?, statement_timestamp(), statement_timestamp()) RETURNING id`, [`size-${randomUUID()}`]))[0]!.id;
        passwordHash = await bcryptPasswordHasher.hash(password);
        app = createApp({ apiRouter: createApiV2Router({ persistence, mediaProvider: {} as CatalogMediaProvider }) });
    }, 60_000);
    beforeEach(async () => {
        const suffix = randomUUID().slice(0, 8).toUpperCase();
        const open = async (price: string): Promise<Side> => {
            const owner = await openTestShop(persistence);
            await run("UPDATE accounts SET password_hash = ? WHERE id = ?", [passwordHash, owner.accountId]);
            return { owner, email: await emailOf(owner.accountId), shop: await stockTestShop(persistence, owner, { size, price, suffix }) };
        };
        a = await open("100.0000");
        b = await open("200.0000");
    }, 30_000);
    afterAll(async () => db?.close());

    it("signs in only the people who run the shop in the address", async () => {
        const session = (await signIn(at(a.owner.storeId), a.email).expect(200)).body.DT;
        expect(session).toMatchObject({ accountId: a.owner.accountId, role: "STORE_OWNER",
            roleGrants: [{ roleCode: "STORE_OWNER", scope: { type: "store", storeId: a.owner.storeId } }] });
        await request(app).get(at(a.owner.storeId)).set("Authorization", `Bearer ${session.token}`).expect(200);

        const wrong = (await signIn(at(a.owner.storeId), a.email, "wrong-password").expect(401)).body;
        for (const [base, email, secret] of [
            [at(b.owner.storeId), a.email, password], ["/api/v1", a.email, password], [at(unknownStore), a.email, password],
            [at(a.owner.storeId), adminEmail, adminPassword],
        ] as const) expect((await signIn(base, email, secret).expect(401)).body).toEqual(wrong);

        // The old address is still the back office of happyshop, which also has a number.
        for (const base of ["/api/v1", at(happyshop)]) {
            expect((await signIn(base, adminEmail, adminPassword).expect(200)).body.DT.role).toBe("SUPER_ADMIN");
        }
    });

    it("answers everyone who does not run the shop alike, whether or not it exists", async () => {
        const lan = await openTestBuyer(persistence, passwordHash);
        await joinTestShop(persistence, lan, a.owner.storeId);
        const reads = ["", "/product/read", `/product/${a.shop.product}`, `/product/${a.shop.product}/variants`, "/category/read",
            `/product/${a.shop.product}/availability`, "/branch/read", "/branch/pickup/read", "/voucher/read", "/banner/read/active",
            `/review/product/${a.shop.product}`, "/size/read", "/payment-return", "/vnpay/ipn", "/profile", "/not-a-route"];
        const writes = ["/login", "/register", "/logout", "/bot/chat", "/cart/add", "/category/create"];
        for (const storeId of [a.owner.storeId, unknownStore]) {
            for (const visitor of [null, lan, b.owner.accountId, adminId]) {
                const send = (test: request.Test) => visitor ? as(visitor, test) : test;
                for (const path of reads) expect((await send(request(app).get(at(storeId, path))).expect(401)).body).toEqual(refused);
                for (const path of writes) expect((await send(request(app).post(at(storeId, path))).send({}).expect(401)).body).toEqual(refused);
            }
        }
        // Lan still has her session as a customer, only not here.
        const slug = await publishTestShop(persistence, a.owner.storeId);
        await as(lan, request(app).get(`/api/v1/shops/${slug}/profile`)).expect(200);
    }, 30_000);

    it("opens every shop an account works in with one customer sign-in, and only with the role it has there", async () => {
        const an = await openTestBuyer(persistence, passwordHash);
        await run("UPDATE stores SET owner_account_id = ? WHERE id = ?", [an, a.owner.storeId]);
        await hireTestStaff(persistence, an, { storeId: b.owner.storeId, branchId: b.shop.outlet, roleCode: "SALES_STAFF" });
        const { token } = (await request(app).post("/api/v1/login").send({ emailOrPhone: await emailOf(an), password }).expect(200)).body.DT;
        const profile = (storeId: string) => request(app).get(at(storeId, "/profile")).set("Authorization", `Bearer ${token}`);
        const rolesIn = async (storeId: string) => {
            const answer = await profile(storeId).expect(200);
            // Moving to a shop never makes the session last longer.
            expect([answer.headers["set-cookie"], answer.body.DT.token]).toEqual([undefined, undefined]);
            expect(answer.body.DT.accountId).toBe(an);
            return answer.body.DT.roles.filter(({ roleCode }: { roleCode: string }) => roleCode !== "CUSTOMER");
        };
        expect(await rolesIn(a.owner.storeId)).toEqual([{ roleCode: "STORE_OWNER", scope: { type: "store", storeId: a.owner.storeId } }]);
        expect(await rolesIn(b.owner.storeId)).toEqual([{ roleCode: "SALES_STAFF", scope: { type: "branch", branchId: b.shop.outlet } }]);
        // Buying at happyshop is not working there.
        expect((await profile(happyshop).expect(401)).body).toEqual(refused);

        await run("DELETE FROM account_roles WHERE account_id = ? AND branch_id = ?", [an, b.shop.outlet]);
        expect((await profile(b.owner.storeId).expect(401)).body).toEqual(refused);
        expect(await rolesIn(a.owner.storeId)).toHaveLength(1);
        await request(app).get("/api/v1/profile").set("Authorization", `Bearer ${token}`).expect(200);
    });

    it("names the shop to the people who run it and says whether customers can visit it", async () => {
        const profile = async () => (await as(a.owner.accountId, request(app).get(at(a.owner.storeId))).expect(200)).body.data;
        const [{ slug }] = await rows<{ slug: string }>("SELECT slug FROM stores WHERE id = ?", [a.owner.storeId]) as [{ slug: string }];
        expect(await profile()).toEqual({ storeId: a.owner.storeId, slug, name: "Nếp", open: false });
        await publishTestShop(persistence, a.owner.storeId);
        expect(await profile()).toMatchObject({ open: true });
        await run("UPDATE stores SET status = 'suspended' WHERE id = ?", [a.owner.storeId]);
        expect(await profile()).toMatchObject({ open: false });
        expect((await as(adminId, request(app).get(at(happyshop))).expect(200)).body.data).toMatchObject({ slug: "happyshop", open: true });
    });

    it("lets each owner fill a draft shop and never touch the other one", async () => {
        for (const [mine, other] of [[a, b], [b, a]] as const) {
            const get = (path: string) => as(mine.owner.accountId, request(app).get(at(mine.owner.storeId, path)));
            const post = (path: string, body: object) => as(mine.owner.accountId, request(app).post(at(mine.owner.storeId, path))).send(body);
            const category = (await post("/category/create", { name: "Bàn" }).expect(200)).body.DT.id;
            const [{ storeId }] = await rows<{ storeId: string }>(
                `SELECT store_id AS "storeId" FROM categories WHERE id = ?`, [category]) as [{ storeId: string }];
            expect(storeId).toBe(mine.owner.storeId);

            // Two starters, the one of the stocked product and the new one.
            expect((await get("/category/read").expect(200)).body.DT).toHaveLength(4);
            expect(ids((await get("/product/read").expect(200)).body)).toEqual([mine.shop.product]);
            expect(ids((await get("/branch/read").expect(200)).body)).toEqual([mine.shop.outlet]);
            expect((await get(`/inventory/${mine.shop.outlet}`).expect(200)).body.DT).toHaveLength(1);
            for (const path of ["/order/read", "/banner/read", "/voucher/read", "/transfer-receipts", "/admin/stock-requests/pending"]) {
                expect((await get(path).expect(200)).body.DT).toEqual([]);
            }

            await get(`/product/${other.shop.product}`).expect(404);
            await get(`/branch/${other.shop.outlet}`).expect(404);
            for (const path of ["/inventory", "/employee/read", "/order/branch"]) {
                const [theirs, nobodys] = [await get(`${path}/${other.shop.outlet}`), await get(`${path}/${unknownStore}`)];
                expect([theirs.status, theirs.body]).toEqual([nobodys.status, nobodys.body]);
                expect(theirs.body.DT ?? []).toEqual([]);
            }
            await as(mine.owner.accountId, request(app).put(at(mine.owner.storeId, `/product/update/${other.shop.product}`)))
                .send({ name: "Ghế của tôi" }).expect(404);
            // Sizes and roles belong to every shop.
            await post("/size/create", { name: `S-${randomUUID().slice(0, 8)}` }).expect(403);
            await get("/role/read").expect(403);
        }
    });

    it("shows an employee one branch, and nothing after the role is gone", async () => {
        const an = await openTestBuyer(persistence, passwordHash);
        const [{ id: warehouse }] = await rows<{ id: string }>(`INSERT INTO branches (store_id, code, name, address, created_at, updated_at)
            VALUES (?, 'KHO', 'Kho', '2 Lê Lợi', statement_timestamp(), statement_timestamp()) RETURNING id`, [a.owner.storeId]) as [{ id: string }];
        const roleCode = "INVENTORY_STAFF";
        await hireTestStaff(persistence, an, { storeId: a.owner.storeId, branchId: a.shop.outlet, roleCode });
        const email = await emailOf(an);
        const session = (await signIn(at(a.owner.storeId), email).expect(200)).body.DT;
        expect(session).toMatchObject({ role: roleCode, roleGrants: [
            { roleCode, scope: { type: "branch", branchId: a.shop.outlet } }] });
        const get = (path: string) => request(app).get(at(a.owner.storeId, path)).set("Authorization", `Bearer ${session.token}`);
        await get("").expect(200);
        await get(`/inventory/${a.shop.outlet}`).expect(200);
        await get(`/inventory/${warehouse}`).expect(403);
        await get("/order/read").expect(403);
        for (const base of [at(b.owner.storeId), "/api/v1"]) await signIn(base, email).expect(401);
        await request(app).get(at(b.owner.storeId)).set("Authorization", `Bearer ${session.token}`).expect(401);

        await run("DELETE FROM account_roles WHERE account_id = ? AND branch_id = ?", [an, a.shop.outlet]);
        for (const path of ["", `/inventory/${a.shop.outlet}`]) expect((await get(path).expect(401)).body).toEqual(refused);
        await signIn(at(a.owner.storeId), email).expect(401);
    });
});
