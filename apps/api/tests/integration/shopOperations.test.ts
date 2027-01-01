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
import { newOrderCode } from "../../src/modules/commerce/application/order-code.js";
import type { V2AccessContext } from "../../src/modules/identity-access/application/access-context.js";
import { createApiV2Router } from "../../src/routes/api-v2.js";
import { signV2AccessToken } from "../../src/security/v2-access-token.js";
import { serializeEntityId } from "../../src/shared/contracts/database-scalars.js";
import { createTestCheckout, type TestCheckout } from "./support/checkout.js";
import { hireTestStaff, joinTestShop, openTestBuyer, openTestShop, stockTestShop, type StockedShop } from "./support/testShop.js";

vi.mock("../../src/middlewares/rateLimit.js", () => {
    const pass: RequestHandler = (_request, _response, next) => next();
    return { rateLimit: () => pass, defaultClientIpKey: () => "test" };
});

vi.mock("../../src/modules/commerce/application/order-code.js", async (original) => {
    const real = await original<typeof import("../../src/modules/commerce/application/order-code.js")>();
    return { newOrderCode: vi.fn(real.newOrderCode) };
});

/** What the people of a shop have to do, and what they sold. Case O3 of docs/platform/specs/store-commerce.md. */
describe.skipIf(process.env.RUN_DATABASE_V2_TESTS !== "true")("Orders to work on and sales on PostgreSQL", () => {
    let db: Sequelize, persistence: V2Persistence, app: Express, checkout: TestCheckout;
    let shop: StockedShop, second: StockedShop, owner: V2AccessContext;

    const rows = <T extends object>(sql: string, replacements: unknown[] = []) => db.query<T>(sql, { type: QueryTypes.SELECT, replacements });
    const run = (sql: string, replacements: unknown[] = []) => db.query(sql, { replacements });
    const call = (method: "get" | "post", path: string, who = owner.accountId, body: object = {}, storeId = owner.storeId) =>
        request(app)[method](`/api/v1/stores/${storeId}${path}`).set("Authorization", `Bearer ${signV2AccessToken({ version: 2, accountId: serializeEntityId(who),
            customerId: null, employeeId: null, roleGrants: [{ roleCode: "CUSTOMER", scope: { type: "global" } }] })}`).send(method === "get" ? undefined : body);
    const list = async (query: Record<string, string> = {}, who?: string) => {
        const { status, body } = await call("get", `/orders?${new URLSearchParams(query)}`, who);
        if (status !== 200) return { refused: `${status} ${body.error.code}` };
        const { orders, needs, totalItems } = body.data as { orders: { id: string; code: string; need: string | null }[]; needs: Record<string, number>; totalItems: number };
        return { ids: orders.map(({ id }) => id), needs: Object.fromEntries(orders.map(({ id, need }) => [id, need])), counts: needs, totalItems };
    };
    const report = async (query: Record<string, string>, who?: string) => {
        const { status, body } = await call("get", `/reports/sales?${new URLSearchParams(query)}`, who);
        return status === 200 ? body.data : `${status} ${body.error.code}`;
    };
    /** Every order has its own customer, because one customer cannot keep many unpaid orders open. */
    const place = async (paymentMode: "vnpay" | "cash_pickup" = "cash_pickup", at = shop, recipientName = "Lan") => {
        const buyer = await joinTestShop(persistence, await openTestBuyer(persistence), owner.storeId);
        const result = await checkout.order(buyer, { checkoutKey: randomUUID(), branchId: at.outlet, recipientName, recipientPhone: "0900000000",
            voucherCode: null, paymentMode, items: [{ variantId: at.variant, quantity: 1 }] });
        if (!("orderId" in result)) throw new Error(`Order fixture failed: ${result.kind}`);
        return result.orderId;
    };
    const pay = async (orderId: string, status = "completed", minutesAgo = 0) => (await rows<{ id: string }>(
        `INSERT INTO payments (store_id, order_id, payment_method_id, provider, merchant_reference, amount, status, paid_at, created_at, updated_at)
         VALUES (?, ?, (SELECT id FROM payment_methods WHERE code = 'VNPAY'), 'vnpay', ?, 150000, ?, CASE WHEN ? = 'completed' THEN statement_timestamp() END,
            statement_timestamp() - make_interval(mins => ?::int), statement_timestamp()) RETURNING id`,
        [owner.storeId, orderId, `vnpay:${orderId}:${randomUUID()}`, status, status, minutesAgo]))[0]!.id;
    const step = (orderId: string, action: string, body: object = {}) => call("post", `/orders/${orderId}/${action}`, owner.accountId, body).expect(200);
    const setOrder = (orderId: string, change: string) => run(`UPDATE orders SET ${change} WHERE store_id = ? AND id = ?`, [owner.storeId, orderId]);
    /** An order that went to the customer at this moment. */
    const sold = async (fulfilledAt: string, at = shop) => {
        const orderId = await place("cash_pickup", at);
        await step(orderId, "confirm");
        await step(orderId, "ready");
        await step(orderId, "handover", { cashReceived: "150000.0000" });
        await setOrder(orderId, `fulfilled_at = '${fulfilledAt}'`);
        return orderId;
    };
    const staff = async (roleCode: string, branchId = shop.outlet) => {
        const accountId = await openTestBuyer(persistence);
        await hireTestStaff(persistence, accountId, { storeId: owner.storeId, branchId, roleCode });
        return accountId;
    };

    beforeAll(async () => {
        const target = env.V2_MIGRATIONS_TARGET_DATABASE;
        if (!target?.endsWith("_test")) throw new Error("Requires an isolated test database.");
        await runV2Migrations("up");
        db = createV2Sequelize(target);
        persistence = createSalesV2Persistence(db);
        await seedV2Database(db, { email: `operations-${randomUUID()}@example.test`, password: "operations-admin-password-123" });
        app = createApp({ apiRouter: createApiV2Router({ persistence, mediaProvider: {} as CatalogMediaProvider }) });
        checkout = createTestCheckout(persistence);
    }, 60_000);
    beforeEach(async () => {
        owner = await openTestShop(persistence);
        const stock = () => stockTestShop(persistence, owner, { price: "150000", suffix: randomUUID().slice(0, 8).toUpperCase() });
        shop = await stock();
        second = await stock();
    }, 30_000);
    afterAll(async () => db?.close());

    it("names one thing to do for every order that waits for the shop, the most urgent first", async () => {
        const confirm = await place();
        const prepare = await place();
        await step(prepare, "confirm");
        const overdue = await place();
        await step(overdue, "confirm");
        await step(overdue, "ready");
        await setOrder(overdue, "pickup_due_at = statement_timestamp() - INTERVAL '1 MINUTE'");
        const paid = await place("vnpay");
        await pay(paid);
        const unclear = await place("vnpay");
        await pay(unclear, "pending", 61);
        const stopped = await place("vnpay");
        await pay(stopped);
        await step(stopped, "exception", { reason: "Vỡ" });
        const giveBack = await place("vnpay");
        const { body } = await call("post", `/payments/${await pay(giveBack)}/refunds`, owner.accountId, { reason: "Hết hàng" }).expect(200);
        const late = await place("vnpay");
        await step(late, "cancel", { reason: "Khách bỏ" });
        await pay(late);
        // Nothing to do here: the customer is paying, or the goods wait at the counter, or it is over.
        const paying = await place("vnpay");
        await pay(paying, "pending", 5);
        const waiting = await place();
        await step(waiting, "confirm");
        await step(waiting, "ready");
        const cancelled = await place();
        await step(cancelled, "cancel", { reason: "Khách đổi ý" });
        const done = await sold("2026-12-01T03:00:00Z");

        const expected = { [giveBack]: "refund", [late]: "refund", [stopped]: "exception", [unclear]: "payment", [overdue]: "overdue",
            [confirm]: "confirm", [paid]: "confirm", [prepare]: "prepare" };
        const any = await list({ need: "any" });
        expect(any).toEqual({ ids: [giveBack, late, stopped, unclear, overdue, confirm, paid, prepare], needs: expected, totalItems: 8,
            counts: { refund: 2, exception: 1, payment: 1, overdue: 1, confirm: 2, prepare: 1 } });
        expect((await list({ need: "refund" })).ids).toEqual([giveBack, late]);
        const all = await list();
        expect(all.totalItems).toBe(12);
        expect(all.ids![0]).toBe(done);
        expect(all.needs).toMatchObject({ ...expected, [paying]: null, [waiting]: null, [cancelled]: null, [done]: null });

        await call("post", `/refunds/${body.data.id}/complete`, owner.accountId, { reference: "FT-1" }).expect(200);
        expect((await list({ need: "refund" })).ids).toEqual([late]);
    }, 30_000);

    it("shows staff only the orders of their branch", async () => {
        const here = await place();
        const there = await place("cash_pickup", second);
        const seller = await staff("SALES_STAFF");
        expect(await list({ need: "any" }, seller)).toMatchObject({ ids: [here], counts: { confirm: 1 }, totalItems: 1 });
        expect(await list({}, seller)).toMatchObject({ ids: [here] });
        expect(await list({ branchId: shop.outlet }, seller)).toMatchObject({ ids: [here] });
        expect(await list({ branchId: second.outlet }, seller)).toEqual({ refused: "403 FORBIDDEN" });
        expect(await list({}, await staff("INVENTORY_STAFF"))).toEqual({ refused: "403 FORBIDDEN" });
        expect(await list({ branchId: second.outlet })).toMatchObject({ ids: [there], counts: { confirm: 1 } });
        // The branch of another shop has no orders here.
        const other = await openTestShop(persistence);
        expect((await call("get", "/orders", other.accountId)).status).toBe(401);
        expect((await call("get", "/orders", other.accountId, {}, other.storeId)).body.data).toMatchObject({ orders: [], totalItems: 0 });
    });

    it("finds an order by its code, name or phone, and turns pages", async () => {
        const lan = await place("cash_pickup", shop, "Lê Thị Lan");
        const odd = await place("cash_pickup", shop, "100% An");
        const [{ code } = { code: "" }] = await rows<{ code: string }>("SELECT code FROM orders WHERE store_id = ? AND id = ?", [owner.storeId, lan]);
        for (const search of [code, code.toLowerCase(), code.slice(2), "thị lan", " Lê Thị "]) expect((await list({ search })).ids, search).toEqual([lan]);
        expect((await list({ search: "0900" })).ids).toEqual([odd, lan]);
        expect((await list({ search: "%" })).ids).toEqual([odd]);
        for (const search of ["_", "\\"]) expect((await list({ search })).ids, search).toEqual([]);
        expect(await list({ search: "0900", limit: "1", page: "2" })).toMatchObject({ ids: [lan], totalItems: 2 });
        await step(lan, "cancel", { reason: "Đổi ý" });
        expect(await list({ status: "cancelled" })).toMatchObject({ ids: [lan], totalItems: 1, counts: { confirm: 1 } });
        for (const query of [{ need: "all" }, { status: "PENDING" }, { page: "0" }, { limit: "101" }, { search: "x".repeat(101) }, { branchId: "x" }, { sort: "id" }]) {
            expect(await list(query as unknown as Record<string, string>), JSON.stringify(query)).toEqual({ refused: "400 INVALID_INPUT" });
        }
    });

    it("gives an order a code people can read out", async () => {
        const ids = [await place(), await place()];
        const codes = (await rows<{ code: string }>("SELECT code FROM orders WHERE store_id = ? AND id IN (?)", [owner.storeId, ids])).map(({ code }) => code);
        for (const code of codes) expect(code).toMatch(/^[2-9A-HJKMNP-TV-Z]{8}$/);
        expect(new Set(codes).size).toBe(2);
        // The rare case that a new order draws the code of an older one.
        vi.mocked(newOrderCode).mockReturnValueOnce(codes[0]!);
        expect(await place()).not.toBe(ids[0]);
        expect((await list({ search: codes[0]! })).totalItems).toBe(1);
    });

    it("counts a sale on the day it went out in Vietnam, once", async () => {
        const last = await sold("2026-11-30T16:59:59Z");
        await sold("2026-11-30T17:00:00Z");
        await sold("2026-12-02T10:00:00Z", second);
        await sold("2026-12-31T17:00:00Z");
        // Ordered in the period, and not handed over.
        await setOrder(await place(), "placed_at = '2026-12-01T05:00:00Z'");
        // A second handover, for a lost answer, does not sell it again.
        await step(last, "handover", { cashReceived: "150000.0000" });
        const { periods, ...total } = await report({ from: "2026-11-30", to: "2026-12-03" });
        expect(total).toEqual({ from: "2026-11-30", to: "2026-12-03", by: "day", sales: "450000.0000", orders: 3, refunds: "0.0000" });
        expect(periods).toEqual([
            { start: "2026-11-30", sales: "150000.0000", orders: 1, refunds: "0.0000" },
            { start: "2026-12-01", sales: "150000.0000", orders: 1, refunds: "0.0000" },
            { start: "2026-12-02", sales: "150000.0000", orders: 1, refunds: "0.0000" }]);
        const months = await report({ from: "2026-11-01", to: "2027-02-01", by: "month" });
        expect(months.periods.map(({ start, orders }: { start: string; orders: number }) => [start, orders])).toEqual([["2026-11-01", 1], ["2026-12-01", 2], ["2027-01-01", 1]]);
        expect(await report({ from: "2026-11-30", to: "2026-12-03", branchId: second.outlet })).toMatchObject({ sales: "150000.0000", orders: 1 });
    }, 30_000);

    it("shows money that went back in its own column, on the day it went back", async () => {
        const orderId = await place("vnpay", second);
        const { id } = (await call("post", `/payments/${await pay(orderId)}/refunds`, owner.accountId, { reason: "Hết hàng" }).expect(200)).body.data;
        const period = { from: "2026-12-01", to: "2026-12-03" };
        await run("UPDATE refunds SET created_at = '2026-12-01T05:00:00Z' WHERE store_id = ? AND id = ?", [owner.storeId, id]);
        expect(await report(period)).toMatchObject({ refunds: "0.0000" });
        await call("post", `/refunds/${id}/complete`, owner.accountId, { reference: "FT-9" }).expect(200);
        await run("UPDATE refunds SET completed_at = '2026-12-01T17:30:00Z' WHERE store_id = ? AND id = ?", [owner.storeId, id]);
        await sold("2026-12-01T17:30:00Z");
        expect(await report(period)).toMatchObject({ sales: "150000.0000", orders: 1, refunds: "150000.0000",
            periods: [{ refunds: "0.0000" }, { sales: "150000.0000", refunds: "150000.0000" }] });
        expect(await report({ ...period, branchId: shop.outlet })).toMatchObject({ sales: "150000.0000", refunds: "0.0000" });
    });

    it("lets the owner see the shop, a branch manager one branch, and nobody else", async () => {
        await sold("2026-12-01T05:00:00Z");
        await sold("2026-12-01T05:00:00Z", second);
        const day = { from: "2026-12-01", to: "2026-12-02" };
        const manager = await staff("BRANCH_MANAGER");
        expect(await report(day)).toMatchObject({ orders: 2 });
        expect(await report(day, manager)).toMatchObject({ orders: 1 });
        expect(await report({ ...day, branchId: shop.outlet }, manager)).toMatchObject({ orders: 1 });
        expect(await report({ ...day, branchId: second.outlet }, manager)).toBe("403 FORBIDDEN");
        for (const role of ["SALES_STAFF", "INVENTORY_STAFF"]) expect(await report(day, await staff(role)), role).toBe("403 FORBIDDEN");
        const other = await openTestShop(persistence);
        expect((await call("get", "/reports/sales?from=2026-12-01&to=2026-12-02", other.accountId, {}, other.storeId)).body.data).toMatchObject({ sales: "0.0000", orders: 0 });
        for (const query of [{}, { from: "2026-12-02", to: "2026-12-01" }, { from: "2026-12-01", to: "2026-12-01" }, { from: "2026-02-30", to: "2026-03-02" },
            { from: "2025-01-01", to: "2026-01-03" }, { from: "2026-12-02", to: "2027-01-01", by: "month" }, { from: "2023-01-01", to: "2026-02-01", by: "month" },
            { from: "0000-01-01", to: "0000-01-02" }, { ...day, by: "week" }]) {
            expect(await report(query as unknown as Record<string, string>), JSON.stringify(query)).toBe("400 INVALID_INPUT");
        }
    }, 30_000);
});
