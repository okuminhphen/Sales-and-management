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
import type { PaymentMode } from "../../src/modules/commerce/application/checkout.contract.js";
import { SequelizeOrderExpiryRepository } from "../../src/modules/commerce/persistence/order-expiry.repository.js";
import type { V2AccessContext } from "../../src/modules/identity-access/application/access-context.js";
import { InventoryReservationExpiryV2Worker } from "../../src/modules/inventory-transfer/application/inventory-reservation-expiry-v2.worker.js";
import { createApiV2Router } from "../../src/routes/api-v2.js";
import { signV2AccessToken } from "../../src/security/v2-access-token.js";
import { serializeEntityId } from "../../src/shared/contracts/database-scalars.js";
import { createTestCheckout, type TestCheckout } from "./support/checkout.js";
import { hireTestStaff, joinTestShop, makeTestProduct, openTestBuyer, openTestShop, stockTestShop, type StockedShop } from "./support/testShop.js";

vi.mock("../../src/middlewares/rateLimit.js", () => {
    const pass: RequestHandler = (_request, _response, next) => next();
    return { rateLimit: () => pass, defaultClientIpKey: () => "test" };
});

type Command = "confirm" | "ready" | "handover" | "cancel";
type Goods = { variantId: string; quantity: number }[];

/** From an order that waits to goods in the hands of the customer. Cases O3, O4 and O5 of docs/platform/specs/store-commerce.md. */
describe.skipIf(process.env.RUN_DATABASE_V2_TESTS !== "true")("Pickup orders on PostgreSQL", () => {
    let db: Sequelize, persistence: V2Persistence, app: Express, checkout: TestCheckout, expiry: SequelizeOrderExpiryRepository;
    let shop: StockedShop, owner: V2AccessContext, buyer: V2AccessContext;

    const rows = <T extends object>(sql: string, replacements: unknown[] = []) => db.query<T>(sql, { type: QueryTypes.SELECT, replacements });
    const run = (sql: string, replacements: unknown[] = []) => db.query(sql, { replacements });
    const send = (orderId: string, command: Command, body: object = {}, who = owner.accountId, storeId = owner.storeId) =>
        request(app).post(`/api/v1/stores/${storeId}/orders/${orderId}/${command}`).send(body).set("Authorization", `Bearer ${signV2AccessToken({
            version: 2, accountId: serializeEntityId(who), customerId: null, employeeId: null, roleGrants: [{ roleCode: "CUSTOMER", scope: { type: "global" } }] })}`);
    /** Where the order is after the command, or why it was refused. */
    const tell = async (...input: Parameters<typeof send>): Promise<string> => {
        const { status, body } = await send(...input);
        return status === 200 ? `${body.data.status}/${body.data.fulfillmentStatus}` : `${status} ${body.error.code}`;
    };
    const place = async (paymentMode: PaymentMode | null = "cash_pickup", { items, voucherCode = null }: { items?: Goods; voucherCode?: string | null } = {}) => {
        const result = await checkout.order(buyer, { checkoutKey: randomUUID(), branchId: shop.outlet, recipientName: "Lan", recipientPhone: "0900000000",
            voucherCode, paymentMode: paymentMode ?? "vnpay", items: items ?? [{ variantId: shop.variant, quantity: 2 }] });
        if (!("orderId" in result)) throw new Error(`Order fixture failed: ${result.kind}`);
        if (paymentMode === null) await run("UPDATE orders SET payment_mode = NULL WHERE store_id = ? AND id = ?", [owner.storeId, result.orderId]);
        return result.orderId;
    };
    const addVoucher = async (value: string) => {
        const code = `V-${randomUUID().slice(0, 8).toUpperCase()}`;
        await run(`INSERT INTO vouchers (store_id, code, discount_type, discount_value, min_order_amount, applies_to_channel, branch_scope, starts_at, ends_at,
                status, created_at, updated_at) VALUES (?, ?, 'fixed', ?, 0, 'online', 'all', statement_timestamp() - INTERVAL '1 DAY',
                statement_timestamp() + INTERVAL '1 DAY', 'active', statement_timestamp(), statement_timestamp())`, [owner.storeId, code, value]);
        return code;
    };
    const addPayment = async (orderId: string, status: string, amount: string, provider = "vnpay") => (await rows<{ id: string }>(
        `INSERT INTO payments (store_id, order_id, payment_method_id, provider, merchant_reference, amount, status, paid_at, created_at, updated_at)
         VALUES (?, ?, (SELECT id FROM payment_methods WHERE code = 'VNPAY'), ?, ?, ?, ?, CASE WHEN ? = 'completed' THEN statement_timestamp() END,
            statement_timestamp(), statement_timestamp()) RETURNING id`, [owner.storeId, orderId, provider, randomUUID(), amount, status, status]))[0]!.id;
    const refund = (paymentId: string, status: string, amount: string) =>
        run(`INSERT INTO refunds (store_id, payment_id, idempotency_key, amount, status, reason, completed_at, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, 'test', CASE WHEN ? = 'completed' THEN statement_timestamp() END, statement_timestamp(), statement_timestamp())`,
        [owner.storeId, paymentId, randomUUID(), amount, status, status]);
    const lapse = (orderId: string) => run(`UPDATE inventory_reservations SET expires_at = statement_timestamp() - INTERVAL '1 SECOND'
        WHERE store_id = ? AND expires_at IS NOT NULL AND order_item_id IN (SELECT id FROM order_items WHERE store_id = ? AND order_id = ?)`,
    [owner.storeId, owner.storeId, orderId]);
    /** What the worker does with this order alone, whatever other tests left behind. */
    const expire = async (orderId: string) => {
        const [hold] = await rows<{ id: string }>(`SELECT r.id FROM inventory_reservations r JOIN order_items i ON i.store_id = r.store_id AND i.id = r.order_item_id
            WHERE r.store_id = ? AND i.order_id = ? ORDER BY r.id LIMIT 1`, [owner.storeId, orderId]);
        return (await expiry.expireCandidate(owner, serializeEntityId(hold!.id))).kind;
    };
    /** Everything that must agree about one order. */
    const facts = async (orderId: string) => {
        const [order] = await rows<object>(`SELECT status || '/' || fulfillment_status AS state, fulfilled_at IS NOT NULL AS fulfilled,
            cancelled_by_account_id AS "cancelledBy", cancellation_reason AS reason FROM orders WHERE store_id = ? AND id = ?`, [owner.storeId, orderId]);
        const list = async (sql: string) => (await rows<{ v: string }>(sql, [owner.storeId, orderId])).map(({ v }) => v);
        return { ...order,
            payments: await list("SELECT provider || ' ' || status || ' ' || amount AS v FROM payments WHERE store_id = ? AND order_id = ? ORDER BY id"),
            holds: await list(`SELECT r.status AS v FROM inventory_reservations r JOIN order_items i ON i.store_id = r.store_id AND i.id = r.order_item_id
                WHERE r.store_id = ? AND i.order_id = ? ORDER BY r.id`),
            moved: await list(`SELECT m.quantity_delta::text AS v FROM inventory_movements m JOIN order_items i ON i.store_id = m.store_id AND i.id = m.order_item_id
                WHERE m.store_id = ? AND i.order_id = ? ORDER BY m.id`),
            voucher: await list("SELECT status AS v FROM voucher_redemptions WHERE store_id = ? AND order_id = ?"),
            history: await list("SELECT to_status || '/' || to_fulfillment_status AS v FROM order_status_history WHERE store_id = ? AND order_id = ? ORDER BY id"),
            events: await list("SELECT event_type AS v FROM outbox_events WHERE store_id = ? AND aggregate_type = 'order' AND aggregate_id = ?::text ORDER BY id"),
        };
    };
    const stock = async (variantId = shop.variant) => (await rows<{ stock: number }>("SELECT stock FROM inventories WHERE store_id = ? AND branch_id = ? AND product_variant_id = ?",
        [owner.storeId, shop.outlet, variantId]))[0]!.stock;

    beforeAll(async () => {
        const target = env.V2_MIGRATIONS_TARGET_DATABASE;
        if (!target?.endsWith("_test")) throw new Error("Requires an isolated test database.");
        await runV2Migrations("up");
        db = createV2Sequelize(target);
        persistence = createSalesV2Persistence(db);
        await seedV2Database(db, { email: `lifecycle-${randomUUID()}@example.test`, password: "lifecycle-admin-password-123" });
        app = createApp({ apiRouter: createApiV2Router({ persistence, mediaProvider: {} as CatalogMediaProvider }) });
        checkout = createTestCheckout(persistence);
        expiry = new SequelizeOrderExpiryRepository(persistence);
    }, 60_000);
    beforeEach(async () => {
        owner = await openTestShop(persistence);
        shop = await stockTestShop(persistence, owner, { price: "150000", suffix: randomUUID().slice(0, 8).toUpperCase() });
        const accountId = await openTestBuyer(persistence);
        await joinTestShop(persistence, accountId, owner.storeId);
        const [customer] = await rows<{ id: string }>("SELECT id FROM customers WHERE store_id = ? AND account_id = ?", [owner.storeId, accountId]);
        buyer = { accountId, storeId: owner.storeId, customerId: customer!.id, employeeId: null, grants: [] };
    }, 30_000);
    afterAll(async () => db?.close());

    it("O3: sells one order for cash, from waiting to handed over", async () => {
        const [group] = await rows<{ id: string }>("SELECT category_id AS id FROM products WHERE store_id = ? AND id = ?", [owner.storeId, shop.product]);
        const lamp = await makeTestProduct(persistence, owner, { categoryId: group!.id, price: "50000", sku: "DEN-1" });
        await run(`INSERT INTO inventories (store_id, branch_id, product_variant_id, stock, created_at, updated_at) VALUES (?, ?, ?, 5, now(), now())`, [owner.storeId, shop.outlet, lamp.variant]);
        const orderId = await place("cash_pickup", { items: [{ variantId: shop.variant, quantity: 2 }, { variantId: lamp.variant, quantity: 1 }], voucherCode: await addVoucher("20000") });

        const confirmed = (await send(orderId, "confirm").expect(200)).body.data;
        expect(confirmed).toEqual({ id: orderId, status: "confirmed", fulfillmentStatus: "preparing", pickupDueAt: expect.any(String) });
        const hours = (Date.parse(confirmed.pickupDueAt) - Date.now()) / 3_600_000;
        expect(hours).toBeGreaterThan(47.9);
        expect(hours).toBeLessThan(48.1);
        // Nothing is sold yet: no money, no stock moved, and the voucher still waits.
        expect(await facts(orderId)).toMatchObject({ payments: [], holds: ["active", "active"], moved: [], voucher: ["reserved"] });
        await lapse(orderId);
        expect(await expire(orderId)).toBe("skipped");
        expect(await tell(orderId, "handover", { cashReceived: "330000.0000" })).toBe("409 ORDER_STATE_CHANGED");

        expect(await tell(orderId, "ready")).toBe("confirmed/ready_for_pickup");
        expect((await send(orderId, "ready").expect(200)).body.data.pickupDueAt).toBe(confirmed.pickupDueAt);
        for (const cashReceived of [null, "329999", "350000.0000"]) {
            expect(await tell(orderId, "handover", { cashReceived })).toBe("409 CASH_AMOUNT_MISMATCH");
        }
        expect(await tell(orderId, "handover", {})).toBe("400 INVALID_INPUT");
        expect(await facts(orderId)).toMatchObject({ state: "confirmed/ready_for_pickup", payments: [], moved: [] });

        expect(await tell(orderId, "handover", { cashReceived: "330000" })).toBe("completed/fulfilled");
        expect(await facts(orderId)).toEqual({ state: "completed/fulfilled", fulfilled: true, cancelledBy: null, reason: null,
            payments: ["cash completed 330000.0000"], holds: ["consumed", "consumed"], moved: ["-2", "-1"], voucher: ["redeemed"],
            history: ["pending/unfulfilled", "confirmed/preparing", "confirmed/ready_for_pickup", "completed/fulfilled"],
            events: ["commerce.order.created", "commerce.order.confirmed", "commerce.order.ready", "commerce.order.completed"] });
        expect([await stock(), await stock(lamp.variant)]).toEqual([98, 4]);
        expect(await rows("SELECT collected_by_account_id AS \"by\", paid_at IS NOT NULL AS paid FROM payments WHERE store_id = ? AND order_id = ?", [owner.storeId, orderId]))
            .toEqual([{ by: owner.accountId, paid: true }]);
        expect(await tell(orderId, "cancel", { reason: "Khách đổi ý" })).toBe("409 ORDER_STATE_CHANGED");
    });

    it("O3: hands an order over once, however many people press", async () => {
        const orderId = await place();
        await send(orderId, "confirm").expect(200);
        await send(orderId, "ready").expect(200);
        const answers = await Promise.all(Array.from({ length: 6 }, () => tell(orderId, "handover", { cashReceived: "300000.0000" })));
        expect(new Set(answers)).toEqual(new Set(["completed/fulfilled"]));
        expect(await facts(orderId)).toMatchObject({ payments: ["cash completed 300000.0000"], moved: ["-2"], holds: ["consumed"] });
        expect((await facts(orderId)).history).toHaveLength(4);
        expect(await stock()).toBe(98);
    });

    it("O3: leaves nothing half done when the handover fails near its end", async () => {
        const orderId = await place();
        await send(orderId, "confirm").expect(200);
        await send(orderId, "ready").expect(200);
        const before = await facts(orderId);
        await run(`CREATE FUNCTION refuse_completed() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
            IF NEW.event_type = 'commerce.order.completed' THEN RAISE EXCEPTION 'broken'; END IF; RETURN NEW; END $$`);
        await run("CREATE TRIGGER refuse_completed BEFORE INSERT ON outbox_events FOR EACH ROW EXECUTE FUNCTION refuse_completed()");
        try {
            expect(await tell(orderId, "handover", { cashReceived: "300000" })).toBe("503 SERVICE_UNAVAILABLE");
        } finally {
            await run("DROP TRIGGER refuse_completed ON outbox_events");
            await run("DROP FUNCTION refuse_completed()");
        }
        expect(await facts(orderId)).toEqual(before);
        expect(await stock()).toBe(100);
        expect(await tell(orderId, "handover", { cashReceived: "300000" })).toBe("completed/fulfilled");
    });

    it("O5: hands over a free order without a payment", async () => {
        const orderId = await place("none", { voucherCode: await addVoucher("300000") });
        await send(orderId, "confirm").expect(200);
        expect((await facts(orderId)).voucher).toEqual(["reserved"]);
        await send(orderId, "ready").expect(200);
        expect(await tell(orderId, "handover", { cashReceived: "0" })).toBe("409 CASH_AMOUNT_MISMATCH");
        expect(await tell(orderId, "handover", { cashReceived: null })).toBe("completed/fulfilled");
        expect(await facts(orderId)).toMatchObject({ payments: [], moved: ["-2"], voucher: ["redeemed"] });
    });

    it.each([["vnpay"], [null]] as const)("lets an order with payment mode %s through only when it is paid in full", async (mode) => {
        const orderId = await place(mode);
        expect(await tell(orderId, "confirm")).toBe("409 PAYMENT_NOT_SETTLED");
        const paymentId = await addPayment(orderId, "completed", "200000");
        expect(await tell(orderId, "confirm")).toBe("409 PAYMENT_NOT_SETTLED");
        await addPayment(orderId, "completed", "100000");
        const open = await addPayment(orderId, "processing", "1");
        expect(await tell(orderId, "confirm")).toBe("409 PAYMENT_NOT_SETTLED");
        // Marked as failed without proof from the provider, so the money may still have moved.
        await run("UPDATE payments SET status = 'failed' WHERE store_id = ? AND id = ?", [owner.storeId, open]);
        expect(await tell(orderId, "confirm")).toBe("409 PAYMENT_NOT_SETTLED");
        await run("DELETE FROM payments WHERE store_id = ? AND id = ?", [owner.storeId, open]);
        // Paid in time. The shop may take longer than the customer had to pay.
        await lapse(orderId);
        expect(await expire(orderId)).toBe("skipped");
        expect(await tell(orderId, "confirm")).toBe("confirmed/preparing");
        await send(orderId, "ready").expect(200);
        await refund(paymentId, "pending", "50000");
        expect(await tell(orderId, "handover", { cashReceived: null })).toBe("409 PAYMENT_NOT_SETTLED");
        await run("UPDATE refunds SET status = 'completed', completed_at = now() WHERE store_id = ?", [owner.storeId]);
        expect(await tell(orderId, "handover", { cashReceived: null })).toBe("409 PAYMENT_NOT_SETTLED");
        await run("DELETE FROM refunds WHERE store_id = ?", [owner.storeId]);
        expect(await tell(orderId, "handover", { cashReceived: "300000" })).toBe("409 CASH_AMOUNT_MISMATCH");
        expect(await tell(orderId, "handover", { cashReceived: null })).toBe("completed/fulfilled");
        expect((await facts(orderId)).payments).toEqual(["vnpay completed 200000.0000", "vnpay completed 100000.0000"]);
    });

    it("goes on with an order that was confirmed before there were later steps", async () => {
        const orderId = await place(null);
        await addPayment(orderId, "completed", "300000");
        await send(orderId, "confirm").expect(200);
        await run("UPDATE orders SET fulfillment_status = 'unfulfilled', pickup_due_at = NULL WHERE store_id = ? AND id = ?", [owner.storeId, orderId]);
        const { body } = await send(orderId, "ready").expect(200);
        expect(body.data).toMatchObject({ fulfillmentStatus: "ready_for_pickup", pickupDueAt: expect.any(String) });

        const lost = await place(null);
        await run("UPDATE orders SET status = 'confirmed' WHERE store_id = ? AND id = ?", [owner.storeId, lost]);
        expect(await tell(lost, "ready")).toBe("409 PAYMENT_NOT_SETTLED");
        await addPayment(lost, "completed", "300000");
        expect(await tell(lost, "ready")).toBe("409 HOLD_EXPIRED");
    });

    it.each(["confirm", "ready"] as const)("cancels an unpaid order after %s and gives everything back", async (last) => {
        const orderId = await place("cash_pickup", { voucherCode: await addVoucher("20000") });
        await send(orderId, "confirm").expect(200);
        if (last === "ready") await send(orderId, "ready").expect(200);
        expect(await tell(orderId, "cancel", { reason: "   " })).toBe("400 INVALID_INPUT");
        expect(await tell(orderId, "cancel", { reason: "Khách không đến" })).toBe("cancelled/cancelled");
        expect(await tell(orderId, "cancel", { reason: "Bấm lại" })).toBe("cancelled/cancelled");
        expect(await facts(orderId)).toMatchObject({ cancelledBy: owner.accountId, reason: "Khách không đến", holds: ["released"], moved: [], voucher: ["released"], payments: [] });
        expect((await facts(orderId)).events.filter((event) => event === "commerce.order.cancelled")).toHaveLength(1);
        expect(await tell(orderId, "confirm")).toBe("409 ORDER_STATE_CHANGED");
    });

    it.each(["pending", "processing", "completed", "failed"])("does not cancel while a payment is %s and nobody knows where the money is", async (status) => {
        const orderId = await place("vnpay");
        await addPayment(orderId, status, "300000");
        const before = await facts(orderId);
        expect(await tell(orderId, "cancel", { reason: "Khách đổi ý" })).toBe("409 PAYMENT_UNRESOLVED");
        await lapse(orderId);
        expect(await expire(orderId)).toBe("skipped");
        expect(await facts(orderId)).toEqual(before);
    });

    it("does not cancel a paid order even when its goods went back to the shelf long ago", async () => {
        const orderId = await place("vnpay");
        await addPayment(orderId, "completed", "300000");
        await run("UPDATE inventory_reservations SET status = 'expired', released_at = now() WHERE store_id = ? AND order_item_id IN (SELECT id FROM order_items WHERE order_id = ?)", [owner.storeId, orderId]);
        expect(await tell(orderId, "cancel", { reason: "Khách đổi ý" })).toBe("409 PAYMENT_UNRESOLVED");
        expect(await facts(orderId)).toMatchObject({ cancelledBy: null });
    });

    it.each(["cash_pickup", "vnpay", "none"] as const)("O4: cancels a whole %s order nobody confirmed or paid in time", async (mode) => {
        const orderId = await place(mode, { voucherCode: await addVoucher(mode === "none" ? "300000" : "20000") });
        expect(await expire(orderId)).toBe("skipped");
        await lapse(orderId);
        if (mode !== "vnpay") expect(await tell(orderId, "confirm")).toBe("409 HOLD_EXPIRED");
        expect(await expire(orderId)).toBe("expired");
        expect(await expire(orderId)).toBe("skipped");
        expect(await facts(orderId)).toEqual({ state: "cancelled/cancelled", fulfilled: false, cancelledBy: null, reason: "Hết hạn giữ hàng", payments: [],
            holds: ["expired"], moved: [], voucher: ["released"], history: ["pending/unfulfilled", "cancelled/cancelled"],
            events: ["commerce.order.created", "commerce.order.cancelled"] });
        expect(await tell(orderId, "confirm")).toBe("409 ORDER_STATE_CHANGED");
    });

    it("O4: cancels a late order once the provider has proved that no payment went through", async () => {
        const orderId = await place("vnpay");
        const paymentId = await addPayment(orderId, "failed", "300000");
        await lapse(orderId);
        expect(await expire(orderId)).toBe("skipped");
        await run(`INSERT INTO payment_events (store_id, payment_id, provider, event_key, event_type, verified_at, processed_at, created_at)
            VALUES (?, ?, 'vnpay', ?, 'vnpay.payment.failed.definitive', now(), now(), now())`, [owner.storeId, paymentId, randomUUID()]);
        expect(await expire(orderId)).toBe("expired");
        expect(await facts(orderId)).toMatchObject({ state: "cancelled/cancelled", holds: ["expired"], payments: ["vnpay failed 300000.0000"] });
    });

    it("leaves a free order from before payment modes for the shop to decide", async () => {
        const orderId = await place("none", { voucherCode: await addVoucher("300000") });
        await run("UPDATE orders SET payment_mode = NULL WHERE store_id = ? AND id = ?", [owner.storeId, orderId]);
        await lapse(orderId);
        expect(await expire(orderId)).toBe("skipped");
        expect(await tell(orderId, "confirm")).toBe("confirmed/preparing");
    });

    it("O4: lets either the shop or the deadline win, never both", async () => {
        const orderIds = [];
        for (let n = 0; n < 3; n += 1) orderIds.push(await place("cash_pickup", { items: [{ variantId: shop.variant, quantity: 1 }] }));
        for (const [n, orderId] of orderIds.entries()) {
            // The deadline passes while the shop is confirming.
            await run(`UPDATE inventory_reservations SET expires_at = statement_timestamp() + INTERVAL '40 MILLISECOND' WHERE store_id = ? AND order_item_id IN
                (SELECT id FROM order_items WHERE store_id = ? AND order_id = ?)`, [owner.storeId, owner.storeId, orderId]);
            await new Promise((done) => setTimeout(done, 30 + n * 10));
            await Promise.all([send(orderId, "confirm"), expire(orderId)]);
            await expire(orderId);
            const { state, holds } = await facts(orderId) as unknown as { state: string; holds: string[] };
            expect([["confirmed/preparing", "active"], ["cancelled/cancelled", "expired"]]).toContainEqual([state, holds[0]]);
        }
    });

    it("never cancels a confirmed order by itself, even when its goods still carry a deadline", async () => {
        const orderId = await place();
        await run("UPDATE orders SET status = 'confirmed' WHERE store_id = ? AND id = ?", [owner.storeId, orderId]);
        await lapse(orderId);
        expect(await expire(orderId)).toBe("skipped");
        expect(await facts(orderId)).toMatchObject({ cancelledBy: null });
    });

    it("passes over protected payments before taking order locks and rechecks money arriving after the scan", async () => {
        const paid = await place("vnpay");
        await addPayment(paid, "processing", "300000");
        await lapse(paid);
        const next = await place("vnpay");
        await lapse(next);
        const holds = await rows<{ id: string }>(`SELECT h.id FROM inventory_reservations h
            JOIN order_items i ON i.store_id = h.store_id AND i.id = h.order_item_id
            WHERE h.store_id = ? AND i.order_id IN (?, ?) ORDER BY h.id`, [owner.storeId, paid, next]);
        const start = BigInt(holds[0]!.id) - 1n;
        const candidate = await expiry.findNextCandidate(start ? serializeEntityId(start) : null);
        expect(candidate?.reservationId).toBe(holds[1]!.id);
        await addPayment(next, "completed", "300000");
        expect(await expiry.expireCandidate(owner, candidate!.reservationId)).toEqual({ kind: "skipped" });
        for (const id of [paid, next]) expect(await facts(id)).toMatchObject({ holds: ["active"] });
    });

    it("finds a late order of any shop and cancels it", async () => {
        const orderId = await place();
        await lapse(orderId);
        const [{ id }] = await rows<{ id: string }>("SELECT max(id) - 1 AS id FROM inventory_reservations WHERE store_id = ?", [owner.storeId]) as [{ id: string }];
        const worker = new InventoryReservationExpiryV2Worker({ repository: { expireCandidate: (scope, hold) => expiry.expireCandidate(scope, hold),
            findNextCandidate: (after) => expiry.findNextCandidate(after ?? (id === "0" ? null : serializeEntityId(id))) } });
        expect(await worker.runOnce()).toBe(true);
        expect(await facts(orderId)).toMatchObject({ state: "cancelled/cancelled" });
    });

    it("answers only the people of the branch, and never about another shop", async () => {
        const orderId = await place();
        const staff = await openTestBuyer(persistence);
        await hireTestStaff(persistence, staff, { storeId: owner.storeId, branchId: shop.outlet, roleCode: "SALES_STAFF" });
        const [elsewhere] = await rows<{ id: string }>(`INSERT INTO branches (store_id, code, name, address, type, pickup_enabled, created_at, updated_at)
            VALUES (?, 'QUAY-2', 'Quầy hai', '2 Lê Lợi', 'branch', TRUE, now(), now()) RETURNING id`, [owner.storeId]);
        const outsider = await openTestBuyer(persistence);
        await hireTestStaff(persistence, outsider, { storeId: owner.storeId, branchId: elsewhere!.id, roleCode: "SALES_STAFF" });
        const stranger = await openTestShop(persistence);
        for (const [command, body] of [["confirm", {}], ["ready", {}], ["handover", { cashReceived: null }], ["cancel", { reason: "x" }]] as const) {
            expect(await tell(orderId, command, body, outsider)).toBe("403 FORBIDDEN");
            expect(await tell(orderId, command, body, buyer.accountId)).toBe("401 UNAUTHENTICATED");
            expect(await tell(orderId, command, body, stranger.accountId, stranger.storeId)).toBe("404 ORDER_NOT_FOUND");
        }
        expect((await facts(orderId)).history).toEqual(["pending/unfulfilled"]);
        expect(await tell(orderId, "confirm", {}, staff)).toBe("confirmed/preparing");
        expect(await tell(orderId, "ready", {}, staff)).toBe("confirmed/ready_for_pickup");
        expect(await tell(orderId, "handover", { cashReceived: "300000" }, staff)).toBe("completed/fulfilled");
        for (const old of ["confirm", "cancel"]) {
            await request(app).post(`/api/v1/order/${orderId}/${old}`).send({}).expect(404);
        }
    });

    it("leaves deliveries and sales at the counter alone", async () => {
        const orderId = await place();
        await run("UPDATE orders SET fulfillment_type = 'delivery' WHERE store_id = ? AND id = ?", [owner.storeId, orderId]);
        for (const [command, body] of [["confirm", {}], ["ready", {}], ["handover", { cashReceived: null }], ["cancel", { reason: "x" }]] as const) {
            expect(await tell(orderId, command, body)).toBe("409 ORDER_STATE_CHANGED");
        }
    });
});
