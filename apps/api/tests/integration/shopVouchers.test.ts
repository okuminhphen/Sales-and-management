import { randomUUID } from "node:crypto";
import type { Express, RequestHandler } from "express";
import { QueryTypes } from "sequelize";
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
import { isolatedShopDb } from "./support/isolatedShopDb.js";
import { createTestLifecycle } from "./support/lifecycle.js";
import { hireTestStaff, joinTestShop, openTestBuyer, openTestShop, publishTestShop, stockTestShop } from "./support/testShop.js";

vi.mock("../../src/middlewares/rateLimit.js", () => {
    const pass: RequestHandler = (_req, _res, next) => next();
    return { rateLimit: () => pass, defaultClientIpKey: () => "test" };
});

const enabled = process.env.RUN_DATABASE_V2_TESTS === "true";
beforeAll(async () => {
    if (!enabled) return;
    if (!env.V2_MIGRATIONS_TARGET_DATABASE?.endsWith("_test")) throw new Error("Requires an isolated test database.");
    await runV2Migrations("up");
}, 60_000);

const web = (persistence: V2Persistence) => createApp({ apiRouter: createApiV2Router({
    persistence, mediaProvider: { upload: vi.fn(), delete: vi.fn() },
}) });
const bearer = (accountId: string) => "Bearer " + signV2AccessToken({ version: 2, accountId, customerId: null, employeeId: null,
    roleGrants: [{ roleCode: "CUSTOMER", scope: { type: "global" } }] });
const terms = { description: "Khách quen 10%", discountType: "percent", discountValue: "10", minOrderAmount: "0",
    maxDiscountAmount: "50000.0000", usageLimit: 3, perCustomerLimit: null,
    startsAt: "2020-01-01T00:00:00.000Z", endsAt: "2099-01-01T00:00:00.000Z" };
const input = { ...terms, code: "vip_10-a" };
const office = (app: Express, owner: V2AccessContext, account = owner.accountId) => {
    const url = `/api/v1/stores/${owner.storeId}/vouchers`;
    const auth = bearer(account);
    return {
        list: (query: object = {}) => request(app).get(url).set("Authorization", auth).query(query),
        create: (changes: object = {}) => request(app).post(url).set("Authorization", auth).send({ ...input, ...changes }),
        edit: (id: string, updatedAt: string, changes: object = {}) => request(app).put(url + "/" + id)
            .set("Authorization", auth).send({ ...terms, updatedAt, ...changes }),
        status: (id: string, updatedAt: string, status: string) => request(app).put(url + "/" + id + "/status")
            .set("Authorization", auth).send({ status, updatedAt }),
    };
};
const checkout = async (app: Express, persistence: V2Persistence, owner: V2AccessContext, account: string) => {
    const { outlet, variant } = await stockTestShop(persistence, owner, { price: "150000", suffix: "VOUCHER" });
    const slug = await publishTestShop(persistence, owner.storeId);
    await joinTestShop(persistence, account, owner.storeId);
    const cart = { items: [{ variantId: variant, quantity: 1 }], branchId: outlet, voucherCode: input.code };
    const post = (path: string, body: object) => request(app).post(`/api/v1/shops/${slug}${path}`).set("Authorization", bearer(account)).send(body);
    const quote = () => post("/checkout/quotes", cart);
    const token = async () => (await quote().expect(200)).body.data.quoteToken as string;
    const place = (quoteToken: string) => post("/orders", { ...cart, quoteToken, checkoutKey: randomUUID(),
        paymentMode: "cash_pickup", recipientName: "Lan", recipientPhone: "0900000000" });
    return { quote, token, place, slug, outlet };
};
const error = async (test: request.Test, status: number, code: string) =>
    expect((await test.expect(status)).body.error.code).toBe(code);

describe.skipIf(!enabled)("Shop voucher HTTP contract on PostgreSQL", () => {
    let fx: Awaited<ReturnType<typeof isolatedShopDb>>, app: Express, owner: V2AccessContext, api: ReturnType<typeof office>;
    let admin: string, buyer: string, storeId: string;
    const sql = <T extends object>(query: string, ...replacements: string[]) => fx.db.query<T>(query, { replacements, type: QueryTypes.SELECT });
    const create = async (changes = {}) => (await api.create(changes).expect(201)).body.data;
    const list = async (query = {}) => (await api.list(query).expect(200)).body.data;
    beforeEach(async () => {
        fx = await isolatedShopDb();
        const email = randomUUID() + "@example.test";
        await seedV2Database(fx.db, { email, password: randomUUID() });
        admin = (await sql<{ id: string }>("SELECT id FROM accounts WHERE email = ?", email))[0]!.id;
        owner = await openTestShop(fx.persistence);
        storeId = owner.storeId;
        buyer = await openTestBuyer(fx.persistence);
        app = web(fx.persistence);
        api = office(app, owner);
    }, 30_000);
    afterEach(async () => { vi.restoreAllMocks(); await fx?.rollback(); });

    it("removes public discovery and requires shop management on all four routes", async () => {
        const { slug, outlet } = await checkout(app, fx.persistence, owner, buyer);
        for (const root of ["/api/v1", "/api/v1/shops/" + slug]) {
            await request(app).get(root + "/voucher/read").expect(404);
            await request(app).get(root + "/vouchers").expect(401);
        }
        await error(request(app).get(`/api/v1/shops/${slug}/vouchers`).set("Authorization", bearer(buyer)), 403, "FORBIDDEN");
        await request(app).get("/api/v1/vouchers").set("Authorization", bearer(admin)).expect(200);
        await office(app, owner, admin).list().expect(401);
        const v = await create();
        for (const roleCode of ["BRANCH_MANAGER", "SALES_STAFF", "INVENTORY_STAFF"]) {
            const staff = await openTestBuyer(fx.persistence);
            await hireTestStaff(fx.persistence, staff, { storeId, branchId: outlet, roleCode });
            const denied = office(app, owner, staff);
            for (const call of [denied.list(), denied.create(), denied.edit(v.id, v.updatedAt), denied.status(v.id, v.updatedAt, "inactive")])
                await error(call, 403, "FORBIDDEN");
        }
    });

    it("creates an active all-shop code, counts holds, pauses and resumes without changing an existing order", async () => {
        const log = vi.spyOn(logger, "info");
        const shop = await checkout(app, fx.persistence, owner, buyer);
        const v = await create();
        expect(v).toEqual({ ...terms, code: "VIP_10-A", discountValue: "10.0000", minOrderAmount: "0.0000", id: expect.any(String),
            status: "active", state: "running", usedCount: 0, updatedAt: expect.any(String) });
        expect(await sql("SELECT applies_to_channel, branch_scope FROM vouchers WHERE store_id = ? AND id = ?", storeId, v.id))
            .toEqual([{ applies_to_channel: "all", branch_scope: "all" }]);
        expect(await list({ q: "", state: "" })).toEqual({ vouchers: [v], pagination: { page: 1, limit: 20, total: 1, totalPages: 1 } });
        const quote = (await shop.quote().expect(200)).body.data;
        expect(quote.totalAmount).toBe("135000.0000");
        expect(quote).not.toHaveProperty("voucherUpdatedAt");
        const order = (await shop.place(quote.quoteToken).expect(200)).body.data;
        expect((await list()).vouchers[0].usedCount).toBe(1);
        const paused = (await api.status(v.id, v.updatedAt, "inactive").expect(200)).body.data;
        expect(paused).toMatchObject({ status: "inactive", state: "paused", usedCount: 1 });
        await error(shop.quote(), 409, "VOUCHER_NOT_ELIGIBLE");
        await error(shop.place(quote.quoteToken), 409, "VOUCHER_NOT_ELIGIBLE");
        const edited = (await api.edit(v.id, paused.updatedAt, { discountValue: "20.0000" }).expect(200)).body.data;
        expect(edited).toMatchObject({ code: v.code, state: "paused", discountValue: "20.0000", usedCount: 1 });
        const lifecycle = createTestLifecycle(fx.persistence);
        expect(await lifecycle.confirm(owner, order.id)).toBe("confirmed/preparing");
        expect(await lifecycle.ready(owner, order.id)).toBe("confirmed/ready_for_pickup");
        expect(await lifecycle.handover(owner, order.id, "135000.0000")).toBe("completed/fulfilled");
        expect(await sql("SELECT status, discount_amount FROM voucher_redemptions WHERE store_id = ? AND order_id = ?", storeId, order.id))
            .toEqual([{ status: "redeemed", discount_amount: "15000.0000" }]);
        expect((await api.status(v.id, edited.updatedAt, "active").expect(200)).body.data).toMatchObject({ state: "running", usedCount: 1 });
        expect((await shop.quote().expect(200)).body.data.totalAmount).toBe("120000.0000");
        for (const action of ["voucher.create", "voucher.update", "voucher.status"])
            expect(log).toHaveBeenCalledWith("v2_http.mutation_audit", expect.objectContaining({ action, resourceId: v.id, accountId: owner.accountId }));
    });

    it("isolates matching codes, immutable IDs and stale millisecond versions", async () => {
        const other = office(app, await openTestShop(fx.persistence));
        const a = await create(), b = (await other.create({ discountValue: "30" }).expect(201)).body.data;
        await error(api.create({ code: a.code }), 409, "VOUCHER_CODE_EXISTS");
        await error(api.edit(b.id, b.updatedAt), 404, "VOUCHER_NOT_FOUND");
        await error(api.status(b.id, b.updatedAt, "inactive"), 404, "VOUCHER_NOT_FOUND");
        const change = (await api.edit(a.id, a.updatedAt, { description: null }).expect(200)).body.data;
        expect(Date.parse(change.updatedAt)).toBeGreaterThan(Date.parse(a.updatedAt));
        await error(api.status(a.id, a.updatedAt, "inactive"), 409, "VOUCHER_CHANGED");
        await error(api.edit(a.id, a.updatedAt), 409, "VOUCHER_CHANGED");
        await error(api.edit(a.id, new Date(Date.parse(change.updatedAt) + 1).toISOString()), 409, "VOUCHER_CHANGED");
        expect((await list()).vouchers).toEqual([change]);
        expect((await other.list().expect(200)).body.data.vouchers).toEqual([b]);
    });

    it("refuses a stale quote after an edit even if the new cap leaves the same price", async () => {
        const shop = await checkout(app, fx.persistence, owner, buyer);
        const v = await create(), before = await shop.token();
        const next = (await api.edit(v.id, v.updatedAt, { maxDiscountAmount: "40000" }).expect(200)).body.data;
        await error(shop.place(before), 409, "PRICE_CHANGED");
        const second = await shop.token();
        await api.edit(v.id, next.updatedAt, { discountValue: "5" }).expect(200);
        await error(shop.place(second), 409, "PRICE_CHANGED");
        expect(await sql("SELECT id FROM orders WHERE store_id = ?", storeId)).toEqual([]);
        expect((await list()).vouchers[0].usedCount).toBe(0);
    });

    it("enforces both limits against actual uses, excludes released holds and filters used_up", async () => {
        const shop = await checkout(app, fx.persistence, owner, buyer);
        const v = await create({ usageLimit: 2 });
        const id = (await shop.place(await shop.token()).expect(200)).body.data.id;
        await shop.place(await shop.token()).expect(200);
        expect((await list({ state: "used_up" })).vouchers).toMatchObject([{ id: v.id, usedCount: 2 }]);
        for (const limit of [{ usageLimit: 1 }, { perCustomerLimit: 1 }])
            await error(api.edit(v.id, v.updatedAt, limit), 409, "VOUCHER_LIMIT_BELOW_USED");
        expect(await createTestLifecycle(fx.persistence).cancel(owner, id, "Test")).toBe("cancelled/cancelled");
        expect((await api.edit(v.id, v.updatedAt, { usageLimit: 1, perCustomerLimit: 1 }).expect(200)).body.data.usedCount).toBe(1);
    });

    it("rejects invalid fields, fractional VND, unsafe limits and invalid UTC windows", async () => {
        for (const bad of [{ code: "ab" }, { code: "a b" }, { code: "A".repeat(51) }, { discountValue: 10 }, { discountValue: "0" },
            { discountValue: "101" }, { discountValue: "1.5" }, { discountType: "fixed" }, { minOrderAmount: "-1" },
            { maxDiscountAmount: "0" }, { minOrderAmount: "1.0001" }, { minOrderAmount: "1000000000000000" },
            { usageLimit: 0 }, { perCustomerLimit: 2147483648 }, { description: "a".repeat(501) }, { endsAt: terms.startsAt },
            { startsAt: "2027-01-01T12:00" }, { status: "active" }, { storeId }]) await error(api.create(bad), 400, "INVALID_INPUT");
        const v = await create({ discountType: "fixed", discountValue: "50000", maxDiscountAmount: null, usageLimit: null });
        expect(v.discountValue).toBe("50000.0000");
        await api.edit(v.id, v.updatedAt, { code: "NEW" }).expect(400);
        await api.status(v.id, v.updatedAt, "draft").expect(400);
        await api.status(v.id, "bad", "active").expect(400);
        await api.edit("bad", v.updatedAt).expect(400);
        for (const query of [{ state: "draft" }, { page: 0 }, { limit: 101 }, { storeId }]) await api.list(query).expect(400);
    });

    it("checks UTC boundaries at the precision stored by PostgreSQL", async () => {
        await error(api.create({ startsAt: "0000-01-01T00:00:00.000Z" }), 400, "INVALID_INPUT");
        await error(api.create({ endsAt: "2020-01-01T00:00:00.100Z" }), 400, "INVALID_INPUT");
        const ended = await create({ startsAt: "2020-01-01T17:00:00Z", endsAt: "2020-02-01T17:00:00Z" });
        expect(ended).toMatchObject({ status: "active", state: "ended", startsAt: "2020-01-01T17:00:00.000Z" });
        expect((await list({ state: "ended" })).vouchers).toEqual([ended]);
    });

    it("searches literal substrings, pages stably, maps old states and preserves hidden restrictions", async () => {
        const v = await create(), next = await create({ code: "NEXT", description: "Khách khác", startsAt: "2098-01-01T00:00:00.000Z" });
        const old = await create({ code: "OLD", description: null });
        await sql("UPDATE vouchers SET status = 'draft', branch_scope = 'selected', applies_to_channel = 'in_store' WHERE store_id = ? AND id = ?", storeId, v.id);
        await sql("UPDATE vouchers SET status = 'expired' WHERE store_id = ? AND id = ?", storeId, old.id);
        expect((await list({ state: "paused", q: "quen 10%" })).vouchers).toMatchObject([{ id: v.id, status: "inactive" }]);
        expect((await list({ state: "ended" })).vouchers).toMatchObject([{ id: old.id, status: "inactive" }]);
        expect((await list({ state: "scheduled" })).vouchers).toEqual([next]);
        expect((await list({ q: "vip_" })).vouchers).toHaveLength(1);
        expect((await list({ q: "%" })).vouchers).toHaveLength(1);
        expect(await list({ limit: 1, page: 2 })).toEqual({ vouchers: [next], pagination: { page: 2, limit: 1, total: 3, totalPages: 3 } });
        expect(await list({ limit: 2, page: 3 })).toEqual({ vouchers: [], pagination: { page: 3, limit: 2, total: 3, totalPages: 2 } });
        await api.edit(v.id, v.updatedAt).expect(200);
        expect(await sql("SELECT branch_scope, applies_to_channel FROM vouchers WHERE store_id = ? AND id = ?", storeId, v.id))
            .toEqual([{ branch_scope: "selected", applies_to_channel: "in_store" }]);
    });
});

describe.skipIf(!enabled)("Concurrent voucher requests on separate PostgreSQL connections", () => {
    it("serializes duplicate creates, checkout and edits of one version", async () => {
        const db = createV2Sequelize(env.V2_MIGRATIONS_TARGET_DATABASE);
        const persistence = createSalesV2Persistence(db);
        try {
            const owner = await openTestShop(persistence);
            const { storeId, accountId } = owner;
            try {
                const app = web(persistence), api = office(app, owner);
                const results = await Promise.all([api.create(), api.create({ code: "VIP_10-A" })]);
                expect(results.map(r => r.status).sort()).toEqual([201, 409]);
                expect(results.find(r => r.status === 409)!.body.error.code).toBe("VOUCHER_CODE_EXISTS");
                const v = results.find(r => r.status === 201)!.body.data;
                const shop = await checkout(app, persistence, owner, accountId);
                const token = await shop.token();
                const [edit, order] = await Promise.all([api.edit(v.id, v.updatedAt, { discountValue: "20" }), shop.place(token)]);
                expect(edit.status).toBe(200);
                const saved = edit.body.data;
                if (order.status === 409) {
                    expect(order.body.error.code).toBe("PRICE_CHANGED");
                    expect(saved.usedCount).toBe(0);
                } else {
                    expect(order.status).toBe(200);
                    expect(saved.usedCount).toBe(1);
                    expect(await db.query("SELECT discount_amount FROM orders WHERE store_id = ? AND id = ?",
                        { replacements: [storeId, order.body.data.id], type: QueryTypes.SELECT })).toEqual([{ discount_amount: "15000.0000" }]);
                }
                const writes = await Promise.all([api.edit(v.id, saved.updatedAt), api.status(v.id, saved.updatedAt, "inactive")]);
                expect(writes.map(r => r.status).sort()).toEqual([200, 409]);
                expect(writes.find(r => r.status === 409)!.body.error.code).toBe("VOUCHER_CHANGED");
            } finally {
                for (const table of ["inventory_reservations", "inventory_movements", "voucher_redemptions", "order_status_history",
                    "order_items", "orders", "vouchers", "inventories", "product_variants", "products", "branches", "customers",
                    "outbox_events", "store_commands", "storefronts", "storefront_revisions", "categories"])
                    await db.query(`DELETE FROM ${table} WHERE store_id = ?`, { replacements: [storeId] });
                await db.query("DELETE FROM stores WHERE id = ?", { replacements: [storeId] });
                await db.query("DELETE FROM accounts WHERE id = ?", { replacements: [accountId] });
            }
        } finally { await db.close(); }
    }, 60_000);
});
