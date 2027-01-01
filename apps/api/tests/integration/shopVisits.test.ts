import { randomUUID } from "node:crypto";
import type { Express } from "express";
import { QueryTypes } from "sequelize";
import request from "supertest";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import * as redis from "../../src/config/redis.js";
import { createV2Sequelize } from "../../src/database/v2/connection.js";
import { runV2Migrations } from "../../src/database/v2/migrate.js";
import { createSalesV2Persistence } from "../../src/database/v2/models.js";
import type { V2Persistence } from "../../src/database/v2/persistence.js";
import { seedV2Database } from "../../src/database/v2/seed.js";
import type { V2AccessContext } from "../../src/modules/identity-access/application/access-context.js";
import { legacyStoreId } from "../../src/modules/stores/persistence/legacy-store.js";
import { logger } from "../../src/observability/logger.js";
import { createApiV2Router } from "../../src/routes/api-v2.js";
import { signV2AccessToken } from "../../src/security/v2-access-token.js";
import { isolatedShopDb } from "./support/isolatedShopDb.js";
import { hireTestStaff, joinTestShop, openTestBuyer, openTestShop, publishTestShop, stockTestShop } from "./support/testShop.js";

const web = (persistence: V2Persistence) => createApp({ apiRouter: createApiV2Router({
    persistence, mediaProvider: { upload: vi.fn(), delete: vi.fn() },
}) });
const bearer = (accountId: string) => "Bearer " + signV2AccessToken({ version: 2, accountId, customerId: null, employeeId: null,
    roleGrants: [{ roleCode: "CUSTOMER", scope: { type: "global" } }] });
const range = { from: "2026-12-30", to: "2027-01-03" };
const endpoint = (slug: string) => "/api/v1/shops/" + slug + "/visits";
const runDb = process.env.RUN_DATABASE_V2_TESTS === "true";

describe.skipIf(!runDb)("Daily shop visits on PostgreSQL", () => {
    let fx: Awaited<ReturnType<typeof isolatedShopDb>>, app: Express, a: V2AccessContext, b: V2AccessContext;
    let path: string, other: string, admin: string;
    const run = (sql: string, ...replacements: string[]) => fx.db.query(sql, { replacements });
    const post = (step: string, url = path) => request(app).post(url).send({ step });
    const report = (who = a.accountId, query: object = range, shop = a) =>
        request(app).get(`/api/v1/stores/${shop.storeId}/reports/visits`).query(query).set("Authorization", bearer(who));
    const counts = (storeId: string) => fx.db.query(`SELECT day::text, step, hits::int FROM shop_visits
        WHERE store_id = ? ORDER BY day, step`, { replacements: [storeId], type: QueryTypes.SELECT });
    const fakeRedis = (incr: () => Promise<number>) => vi.spyOn(redis, "getReadyRedisClient")
        .mockReturnValue({ incr, expire: vi.fn(), ttl: async () => 5 } as unknown as ReturnType<typeof redis.getReadyRedisClient>);

    beforeAll(async () => { await runV2Migrations("up"); }, 60_000);
    beforeEach(async () => {
        fx = await isolatedShopDb();
        const email = randomUUID() + "@example.test";
        await seedV2Database(fx.db, { email, password: randomUUID() });
        admin = (await fx.db.query<{ id: string }>("SELECT id FROM accounts WHERE email = ?",
            { type: QueryTypes.SELECT, replacements: [email] }))[0]!.id;
        a = await openTestShop(fx.persistence);
        b = await openTestShop(fx.persistence);
        path = endpoint(await publishTestShop(fx.persistence, a.storeId));
        other = endpoint(await publishTestShop(fx.persistence, b.storeId));
        app = web(fx.persistence);
    }, 30_000);
    afterEach(async () => {
        vi.useRealTimers();
        vi.restoreAllMocks();
        await fx?.rollback();
    });

    it("accepts only three steps, ignores credentials and never logs visitor input, even for invalid JSON", async () => {
        const logs = [vi.spyOn(logger, "info"), vi.spyOn(logger, "warn"), vi.spyOn(logger, "error")];
        const incr = vi.fn(async () => 1);
        fakeRedis(incr);
        const ping = (url: string) => request(app).post(url).set("X-Request-ID", "private-request")
            .set("User-Agent", "private-browser").set("Cookie", "sid=private-session")
            .set("Authorization", "Bearer private-account").set("X-Forwarded-For", "192.0.2.1");
        const accepted = await ping(path).send({ step: "visit" }).expect(204);
        expect(accepted.headers["set-cookie"]).toBeUndefined();
        expect(accepted.headers["x-request-id"]).toBeUndefined();
        await request(app).options(path + "?visitor=private-query").set("X-Request-ID", "private-request");
        await ping(path + "?user=private-query").send({ step: "visit" }).expect(400);
        await ping(path).type("json").send('{"private-json":').expect(400);
        for (const body of [{}, { step: "order" }, { step: "checkout", storeId: b.storeId }, { step: "visit", id: "private-id" }])
            await ping(path).send(body).expect(400);
        expect(JSON.stringify(logs.map(log => log.mock.calls))).not.toMatch(/private-|192\.0\.2\.1/);
        expect(incr.mock.calls.every(call => String(call) === "rate-limit:shop-visits:" + a.storeId)).toBe(true);
        expect(incr).toHaveBeenCalled();
        expect(await counts(a.storeId)).toEqual([expect.objectContaining({ step: "visit", hits: 1 })]);
        expect(await counts(b.storeId)).toEqual([]);
    });

    it("excludes drafts, suspended shops, unknown slugs, preview and admin routes", async () => {
        await joinTestShop(fx.persistence, await openTestBuyer(fx.persistence), a.storeId);
        await run("UPDATE storefronts SET live_revision_id = NULL WHERE store_id = ?", a.storeId);
        await post("visit").expect(404);
        const draft = await openTestShop(fx.persistence);
        const [unopened] = await fx.db.query<{ slug: string }>("SELECT slug FROM stores WHERE id = ?",
            { type: QueryTypes.SELECT, replacements: [draft.storeId] });
        await post("visit", endpoint(unopened!.slug)).expect(404);
        await run("UPDATE stores SET status = 'suspended' WHERE id = ?", b.storeId);
        await post("visit", other).expect(404);
        await post("visit", endpoint("missing-" + randomUUID())).expect(404);
        for (const suffix of ["/visits", "/preview/visits"])
            await post("visit", `/api/v1/stores/${a.storeId}${suffix}`).set("Authorization", bearer(a.accountId)).expect(404);
        for (const shop of [a, b, draft]) expect(await counts(shop.storeId)).toEqual([]);
    });

    it("supports HappyShop without a slug and keeps its report separate", async () => {
        const id = await legacyStoreId(fx.persistence);
        await run("UPDATE stores SET status = 'active' WHERE id = ?", id);
        await run("DELETE FROM shop_visits WHERE store_id = ?", id);
        vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-01T00:00:00Z") });
        await post("visit", "/api/v1/visits").expect(204);
        vi.useRealTimers();
        const answer = await request(app).get("/api/v1/reports/visits").query({ from: "2026-01-01", to: "2029-01-01", by: "month" })
            .set("Authorization", bearer(admin)).expect(200);
        expect(answer.body.data).toMatchObject({ firstRecordedOn: "2027-01-01", visits: 1 });
        expect(await counts(a.storeId)).toEqual([]);
        await run("UPDATE stores SET status = 'suspended' WHERE id = ?", id);
        await post("visit", "/api/v1/visits").expect(404);
    });

    it("limits by shop, tolerates Redis failure, and isolates a failed counter from page reads", async () => {
        const incr = vi.fn(async () => 100000);
        fakeRedis(incr);
        await post("checkout").expect(429);
        expect(await counts(a.storeId)).toEqual([]);
        incr.mockRejectedValueOnce(new Error("redis down"));
        await post("visit").expect(204);
        incr.mockResolvedValue(1);
        fx.db.addHook("beforeQuery", "offline", ({ type }) => {
            if (type === QueryTypes.INSERT) throw new Error("counter offline");
        });
        try { await post("product").expect(503); }
        finally { fx.db.removeHook("beforeQuery", "offline"); }
        await request(app).get(path.slice(0, -"/visits".length)).expect(200);
        expect(await counts(a.storeId)).toEqual([expect.objectContaining({ hits: 1, step: "visit" })]);
    });

    it("groups at midnight in Vietnam and compares only orders since the first recorded day", async () => {
        const { outlet } = await stockTestShop(fx.persistence, a, { price: "15000", suffix: "VN" });
        const buyer = await joinTestShop(fx.persistence, await openTestBuyer(fx.persistence), a.storeId);
        const before = (await report().expect(200)).body.data;
        expect(before).toMatchObject({ firstRecordedOn: null, visits: null, checkouts: null, abandonmentPercent: null });
        await run(`INSERT INTO orders (store_id, code, checkout_key, customer_id, fulfillment_branch_id, channel, fulfillment_type,
                subtotal_amount, total_amount, placed_at, created_at, updated_at)
            SELECT ?, 'TEST-' || n, 'key-' || n, ?, ?, 'online', 'store_pickup', 1, 1, now(), t::timestamptz, now()
            FROM (VALUES (1,'2026-12-30 16:59:59Z'), (2,'2026-12-31 16:59:59Z'),
                (3,'2026-12-31 17:00Z'), (4,'2026-12-31 17:01Z'), (5,'2027-01-02 17:00Z')) v(n,t)`,
            a.storeId, buyer.customerId!, outlet);
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(new Date("2026-12-31T16:59:59.999Z"));
        for (const step of ["visit", "product", "checkout", "checkout", "checkout"]) await post(step).expect(204);
        vi.setSystemTime(new Date("2026-12-31T17:00:00Z"));
        await post("checkout").expect(204);
        await post("visit", other).expect(204);
        vi.useRealTimers();
        const data = (await report().expect(200)).body.data;
        expect(data).toMatchObject({ ...range, by: "day", firstRecordedOn: "2026-12-31", visits: 1, productViews: 1,
            checkouts: 4, onlineOrders: 4, trackedOrders: 3, abandonmentPercent: 25, periods: [
                { start: "2026-12-30", visits: null, productViews: null, checkouts: null, onlineOrders: 1, abandonmentPercent: null },
                { start: "2026-12-31", visits: 1, productViews: 1, checkouts: 3, onlineOrders: 1, abandonmentPercent: 66.7 },
                { start: "2027-01-01", visits: 0, checkouts: 1, onlineOrders: 2, abandonmentPercent: 0 },
                { start: "2027-01-02", visits: 0, checkouts: 0, onlineOrders: 0, abandonmentPercent: null },
            ] });
        const jan = await report(a.accountId, { from: "2027-01-01", to: "2027-02-01", by: "month" }).expect(200);
        expect(jan.body.data).toMatchObject({ firstRecordedOn: "2026-12-31", periods: [{ start: "2027-01-01", checkouts: 1, onlineOrders: 3 }] });
        expect((await report(b.accountId, range, b).expect(200)).body.data).toMatchObject({ visits: 1, checkouts: 0, onlineOrders: 0 });
    });

    it("uses sales report permissions and range limits, including branch restrictions on orders", async () => {
        const staff = async (roleCode: string, branchId: string) => {
            const account = await openTestBuyer(fx.persistence);
            await hireTestStaff(fx.persistence, account, { storeId: a.storeId, branchId, roleCode });
            return account;
        };
        const { outlet } = await stockTestShop(fx.persistence, a, { price: "12000", suffix: "A" });
        const buyer = await joinTestShop(fx.persistence, await openTestBuyer(fx.persistence), a.storeId);
        await run(`INSERT INTO branches (store_id, code, name, address, created_at, updated_at)
            VALUES (?, 'OTHER', 'Other', 'Test', now(), now())`, a.storeId);
        await run(`INSERT INTO orders (store_id, code, checkout_key, customer_id, fulfillment_branch_id, channel, fulfillment_type,
                subtotal_amount, total_amount, placed_at, created_at, updated_at)
            SELECT store_id, code, code, ?, id, 'online', 'store_pickup', 1, 1, now(), '2027-01-01 00:00Z', now()
            FROM branches WHERE store_id = ?`, buyer.customerId!, a.storeId);
        await report(b.accountId).expect(401);
        await report(buyer.accountId).expect(401);
        await report(await staff("SALES_STAFF", outlet)).expect(403);
        const manager = await staff("BRANCH_MANAGER", outlet);
        vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-01T03:00:00Z") });
        await post("visit").set("Authorization", bearer(a.accountId)).expect(204);
        for (const step of ["product", "checkout", "checkout", "checkout"]) await post(step).expect(204);
        vi.useRealTimers();
        const branch = (await report(manager).expect(200)).body.data;
        const countsForBranch = { visits: 1, productViews: 1, checkouts: 3, onlineOrders: 1, trackedOrders: 1 };
        expect(branch).toMatchObject({ ...countsForBranch, orderScope: "branches", abandonmentPercent: null });
        expect(branch.periods[2]).toMatchObject({ ...countsForBranch, start: "2027-01-01" });
        expect(branch.periods.map((p: { abandonmentPercent: number | null }) => p.abandonmentPercent))
            .toEqual([null, null, null, null]);
        const shop = (await report().expect(200)).body.data;
        expect(shop).toMatchObject({ orderScope: "shop", checkouts: 3, onlineOrders: 2, trackedOrders: 2, abandonmentPercent: 33.3 });
        expect(shop.periods[2].abandonmentPercent).toBe(33.3);
        for (const bad of [{ from: "0000-01-01" }, { from: "2026-02-29" }, { to: range.from }, { to: "2029-01-01" },
            { by: "month" }, { storeId: b.storeId }, { branchId: outlet }])
            await report(a.accountId, { ...range, ...bad }).expect(400);
    });
});

describe.skipIf(!runDb)("Concurrent visits on independent PostgreSQL connections", () => {
    it("increments a single row without losing simultaneous visits", async () => {
        await runV2Migrations("up");
        const db = createV2Sequelize(env.V2_MIGRATIONS_TARGET_DATABASE);
        const persistence = createSalesV2Persistence(db);
        try {
            const shop = await openTestShop(persistence);
            try {
                const url = endpoint(await publishTestShop(persistence, shop.storeId));
                const app = web(persistence);
                // Keep the burst on one day even if CI happens to run at local midnight.
                vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-01T00:00:00Z") });
                const replies = await Promise.all(Array.from({ length: 24 }, () => request(app).post(url).send({ step: "visit" })));
                expect(replies.map(r => r.status)).toEqual(Array(24).fill(204));
                expect(await db.query("SELECT hits::int FROM shop_visits WHERE store_id = ? AND step = 'visit'",
                    { type: QueryTypes.SELECT, replacements: [shop.storeId] })).toEqual([{ hits: 24 }]);
            } finally {
                vi.useRealTimers();
                for (const table of ["outbox_events", "store_commands", "storefronts", "storefront_revisions", "categories"])
                    await db.query(`DELETE FROM ${table} WHERE store_id = ?`, { replacements: [shop.storeId] });
                await db.query("DELETE FROM shop_visits WHERE store_id = ?", { replacements: [shop.storeId] });
                await db.query("DELETE FROM stores WHERE id = ?", { replacements: [shop.storeId] });
                await db.query("DELETE FROM accounts WHERE id = ?", { replacements: [shop.accountId] });
            }
        } finally { await db.close(); }
    }, 60_000);
});
