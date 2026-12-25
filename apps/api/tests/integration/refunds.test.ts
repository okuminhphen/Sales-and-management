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
import { SequelizeOrderExpiryRepository } from "../../src/modules/commerce/persistence/order-expiry.repository.js";
import type { V2AccessContext } from "../../src/modules/identity-access/application/access-context.js";
import { askWithItsMerchant, PaymentReconciler } from "../../src/modules/payment/application/payment-reconciler.js";
import type { VnPayFinding } from "../../src/modules/payment/application/vnpay-gateway.port.js";
import { SequelizePaymentConfigRepository } from "../../src/modules/payment/persistence/payment-config.repository.js";
import { SequelizeUnsettledPaymentRepository } from "../../src/modules/payment/persistence/unsettled-payment.repository.js";
import { SequelizeVnPayPaymentCallbackV2Repository } from "../../src/modules/payment/persistence/vnpay-payment-callback-v2.repository.js";
import { createApiV2Router } from "../../src/routes/api-v2.js";
import { signV2AccessToken } from "../../src/security/v2-access-token.js";
import { serializeEntityId, type Money } from "../../src/shared/contracts/database-scalars.js";
import { createTestCheckout, type TestCheckout } from "./support/checkout.js";
import { giveTestMerchant, testBox } from "./support/merchant.js";
import { hireTestStaff, joinTestShop, openTestBuyer, openTestShop, stockTestShop, type StockedShop } from "./support/testShop.js";

vi.mock("../../src/middlewares/rateLimit.js", () => {
    const pass: RequestHandler = (_request, _response, next) => next();
    return { rateLimit: () => pass, defaultClientIpKey: () => "test" };
});

/** Money that has to go back, and money nobody told us about. Case O4 of docs/platform/specs/store-commerce.md. */
describe.skipIf(process.env.RUN_DATABASE_V2_TESTS !== "true")("Refunds and unsettled payments on PostgreSQL", () => {
    let db: Sequelize, persistence: V2Persistence, app: Express, checkout: TestCheckout;
    let shop: StockedShop, owner: V2AccessContext, buyer: V2AccessContext;

    const rows = <T extends object>(sql: string, replacements: unknown[] = []) => db.query<T>(sql, { type: QueryTypes.SELECT, replacements });
    const run = (sql: string, replacements: unknown[] = []) => db.query(sql, { replacements });
    const call = (method: "get" | "post", path: string, body: object = {}, who = owner.accountId, storeId = owner.storeId) =>
        request(app)[method](`/api/v1/stores/${storeId}${path}`).set("Authorization", `Bearer ${signV2AccessToken({ version: 2, accountId: serializeEntityId(who),
            customerId: null, employeeId: null, roleGrants: [{ roleCode: "CUSTOMER", scope: { type: "global" } }] })}`).send(method === "get" ? undefined : body);
    /** What the server says in a few words: the state after the command, or why it was refused. */
    const tell = async (path: string, body: object = {}, who?: string, storeId?: string): Promise<string> => {
        const { status, body: { data, error } } = await call("post", path, body, who, storeId);
        return status === 200 ? data.fulfillmentStatus ? `${data.status}/${data.fulfillmentStatus}` : data.status : `${status} ${error.code}`;
    };
    const addVoucher = async () => {
        const code = `V-${randomUUID().slice(0, 8).toUpperCase()}`;
        await run(`INSERT INTO vouchers (store_id, code, discount_type, discount_value, min_order_amount, applies_to_channel, branch_scope, starts_at, ends_at,
                status, created_at, updated_at) VALUES (?, ?, 'fixed', 20000, 0, 'online', 'all', statement_timestamp() - INTERVAL '1 DAY',
                statement_timestamp() + INTERVAL '1 DAY', 'active', statement_timestamp(), statement_timestamp())`, [owner.storeId, code]);
        return code;
    };
    const place = async (paymentMode: "vnpay" | "cash_pickup" = "vnpay", voucherCode: string | null = null) => {
        const result = await checkout.order(buyer, { checkoutKey: randomUUID(), branchId: shop.outlet, recipientName: "Lan", recipientPhone: "0900000000",
            voucherCode, paymentMode, items: [{ variantId: shop.variant, quantity: 2 }] });
        if (!("orderId" in result)) throw new Error(`Order fixture failed: ${result.kind}`);
        return result.orderId;
    };
    /** `age` is how many minutes ago the customer was sent to VNPay. */
    const addPayment = async (orderId: string, status = "completed", { amount = "300000", age = 0 }: { amount?: string; age?: number } = {}) => (await rows<{ id: string }>(
        `INSERT INTO payments (store_id, order_id, payment_method_id, provider, merchant_reference, amount, status, paid_at, next_check_at, created_at, updated_at)
         VALUES (?, ?, (SELECT id FROM payment_methods WHERE code = 'VNPAY'), 'vnpay', ?, ?, ?, CASE WHEN ? = 'completed' THEN statement_timestamp() END,
            statement_timestamp() - make_interval(mins => ?::int) + INTERVAL '17 MINUTE', statement_timestamp() - make_interval(mins => ?::int), statement_timestamp()) RETURNING id`,
        [owner.storeId, orderId, `vnpay:${orderId}:${randomUUID()}`, amount, status, status, age, age]))[0]!.id;
    const paidOrder = async (voucherCode: string | null = null) => {
        const orderId = await place("vnpay", voucherCode);
        return { orderId, paymentId: await addPayment(orderId, "completed", { amount: voucherCode ? "280000" : "300000" }) };
    };
    const lapse = (orderId: string) => run(`UPDATE inventory_reservations SET expires_at = statement_timestamp() - INTERVAL '1 SECOND'
        WHERE store_id = ? AND expires_at IS NOT NULL AND order_item_id IN (SELECT id FROM order_items WHERE store_id = ? AND order_id = ?)`, [owner.storeId, owner.storeId, orderId]);
    const expire = async (orderId: string) => {
        const [hold] = await rows<{ id: string }>(`SELECT r.id FROM inventory_reservations r JOIN order_items i ON i.store_id = r.store_id AND i.id = r.order_item_id
            WHERE r.store_id = ? AND i.order_id = ? LIMIT 1`, [owner.storeId, orderId]);
        return (await new SequelizeOrderExpiryRepository(persistence).expireCandidate(owner, serializeEntityId(hold!.id))).kind;
    };
    const facts = async (orderId: string) => {
        const list = async (sql: string) => (await rows<{ v: string }>(sql, [owner.storeId, orderId])).map(({ v }) => v);
        return { state: (await list("SELECT status || '/' || fulfillment_status AS v FROM orders WHERE store_id = ? AND id = ?"))[0],
            payments: await list("SELECT status AS v FROM payments WHERE store_id = ? AND order_id = ? ORDER BY id"),
            refunds: await list(`SELECT r.status || ' ' || r.amount AS v FROM refunds r JOIN payments p ON p.store_id = r.store_id AND p.id = r.payment_id
                WHERE r.store_id = ? AND p.order_id = ? ORDER BY r.id`),
            holds: await list(`SELECT r.status AS v FROM inventory_reservations r JOIN order_items i ON i.store_id = r.store_id AND i.id = r.order_item_id
                WHERE r.store_id = ? AND i.order_id = ? ORDER BY r.id`),
            voucher: await list("SELECT status AS v FROM voucher_redemptions WHERE store_id = ? AND order_id = ?"),
            history: await list("SELECT to_status || '/' || to_fulfillment_status AS v FROM order_status_history WHERE store_id = ? AND order_id = ? ORDER BY id") };
    };
    const refund = (paymentId: string, who?: string) => call("post", `/payments/${paymentId}/refunds`, { reason: "Hàng hỏng" }, who);
    const staff = async (roleCode: string, branchId = shop.outlet) => {
        const accountId = await openTestBuyer(persistence);
        await hireTestStaff(persistence, accountId, { storeId: owner.storeId, branchId, roleCode });
        return accountId;
    };
    /** One look of the worker, at one payment only, with VNPay answering as told. */
    const reconcile = async (paymentId: string, finding: VnPayFinding | Error) => {
        await run("UPDATE payments SET next_check_at = statement_timestamp() + INTERVAL '1 HOUR' WHERE id <> ? AND next_check_at <= statement_timestamp()", [paymentId]);
        const ask = vi.fn(async () => { if (finding instanceof Error) throw finding; return finding; });
        const worked = await new PaymentReconciler({ payments: new SequelizeUnsettledPaymentRepository(persistence),
            callbacks: new SequelizeVnPayPaymentCallbackV2Repository(persistence), ask }).runOnce();
        return { worked, asked: ask.mock.calls.length };
    };

    beforeAll(async () => {
        const target = env.V2_MIGRATIONS_TARGET_DATABASE;
        if (!target?.endsWith("_test")) throw new Error("Requires an isolated test database.");
        await runV2Migrations("up");
        db = createV2Sequelize(target);
        persistence = createSalesV2Persistence(db);
        await seedV2Database(db, { email: `refunds-${randomUUID()}@example.test`, password: "refunds-admin-password-123" });
        app = createApp({ apiRouter: createApiV2Router({ persistence, mediaProvider: {} as CatalogMediaProvider }) });
        checkout = createTestCheckout(persistence);
    }, 60_000);
    beforeEach(async () => {
        owner = await openTestShop(persistence);
        shop = await stockTestShop(persistence, owner, { price: "150000", suffix: randomUUID().slice(0, 8).toUpperCase() });
        buyer = await joinTestShop(persistence, await openTestBuyer(persistence), owner.storeId);
    }, 30_000);
    afterAll(async () => db?.close());

    it("gives the money, the goods and the voucher back when a paid order cannot be handed over", async () => {
        const { orderId, paymentId } = await paidOrder(await addVoucher());
        expect(await tell(`/orders/${orderId}/confirm`)).toBe("confirmed/preparing");
        expect(await tell(`/orders/${orderId}/exception`, { reason: "Vỡ khi đóng gói" })).toBe("confirmed/exception");
        expect(await tell(`/orders/${orderId}/exception`, { reason: "Vỡ khi đóng gói" })).toBe("confirmed/exception");
        expect(await tell(`/orders/${orderId}/handover`, { cashReceived: null })).toBe("409 ORDER_STATE_CHANGED");
        expect(await tell(`/orders/${orderId}/cancel`, { reason: "Khách đổi ý" })).toBe("409 PAYMENT_UNRESOLVED");

        const opened = (await refund(paymentId).expect(200)).body.data;
        expect(opened).toEqual({ id: expect.any(String), paymentId, status: "pending", amount: "280000.0000", reason: "Hàng hỏng",
            reference: null, createdAt: expect.any(String), completedAt: null });
        for (const [step, body] of [["ready", {}], ["cancel", { reason: "x" }]] as const) {
            expect(await tell(`/orders/${orderId}/${step}`, body)).toMatch(/^409 PAYMENT_/);
        }
        expect(await facts(orderId)).toMatchObject({ refunds: ["pending 280000.0000"], holds: ["active"], voucher: ["redeemed"] });

        const closed = (await call("post", `/refunds/${opened.id}/complete`, { reference: " VNP-778 " }).expect(200)).body.data;
        expect(closed).toMatchObject({ status: "completed", reference: "VNP-778", completedAt: expect.any(String) });
        expect(await facts(orderId)).toEqual({ state: "cancelled/cancelled", payments: ["completed"], refunds: ["completed 280000.0000"], holds: ["released"],
            voucher: ["released"], history: ["pending/unfulfilled", "confirmed/preparing", "confirmed/exception", "cancelled/cancelled"] });
        const [who] = await rows(`SELECT requested_by_account_id AS asked, processed_by_account_id AS done FROM refunds WHERE store_id = ? AND id = ?`, [owner.storeId, opened.id]);
        expect(who).toEqual({ asked: owner.accountId, done: owner.accountId });
        // Told again, it answers the same. Told something else, it says so.
        expect(await tell(`/refunds/${opened.id}/complete`, { reference: "VNP-778" })).toBe("completed");
        expect(await tell(`/refunds/${opened.id}/complete`, { reference: "VNP-779" })).toBe("409 REFUND_CLOSED");
        expect(await tell(`/refunds/${opened.id}/cancel`)).toBe("409 REFUND_CLOSED");
        expect((await refund(paymentId)).body.error.code).toBe("PAYMENT_NOT_REFUNDABLE");
    });

    it("opens one refund however often it is asked, and closes it once", async () => {
        const { orderId, paymentId } = await paidOrder();
        const opened = await Promise.all([refund(paymentId), refund(paymentId), refund(paymentId)]);
        expect(opened.map(({ status }) => status)).toEqual([200, 200, 200]);
        const ids = new Set(opened.map(({ body }) => body.data.id));
        expect(ids.size).toBe(1);
        // A refund of an order nobody confirmed also stops it.
        expect((await facts(orderId)).state).toBe("pending/exception");
        const [id] = ids;
        const closed = await Promise.all(["A-1", "A-2"].map((reference) => tell(`/refunds/${id}/complete`, { reference })));
        expect(closed.sort()).toEqual(["409 REFUND_CLOSED", "completed"]);
        expect(await facts(orderId)).toMatchObject({ state: "cancelled/cancelled", refunds: ["completed 300000.0000"], holds: ["released"] });
    });

    it("lets the order go on after a refund that was a mistake", async () => {
        const late = await paidOrder();
        const early = await paidOrder();
        await tell(`/orders/${late.orderId}/confirm`);
        for (const { orderId, paymentId } of [late, early]) {
            const { id } = (await refund(paymentId).expect(200)).body.data;
            expect(await tell(`/refunds/${id}/cancel`)).toBe("cancelled");
            expect(await tell(`/refunds/${id}/cancel`)).toBe("cancelled");
            expect(await tell(`/refunds/${id}/complete`, { reference: "X" })).toBe("409 REFUND_CLOSED");
            if (orderId === early.orderId) expect(await tell(`/orders/${orderId}/confirm`)).toBe("confirmed/preparing");
            expect(await tell(`/orders/${orderId}/ready`)).toBe("confirmed/ready_for_pickup");
            expect(await tell(`/orders/${orderId}/handover`, { cashReceived: null })).toBe("completed/fulfilled");
            expect((await refund(paymentId)).body.error.code).toBe("ORDER_ALREADY_HANDED_OVER");
        }
        // The second refund of a payment is a new one.
        const again = await paidOrder();
        const first = (await refund(again.paymentId)).body.data.id;
        await tell(`/refunds/${first}/cancel`);
        expect((await refund(again.paymentId).expect(200)).body.data.id).not.toBe(first);
    });

    it("has nothing to refund without money, and one transfer pays back one refund", async () => {
        const unpaid = await place("cash_pickup");
        expect(await tell(`/orders/${unpaid}/exception`, { reason: "Hết hàng" })).toBe("409 ORDER_NOT_PAID");
        const open = await place();
        const pending = await addPayment(open, "pending");
        expect(await tell(`/orders/${open}/exception`, { reason: "Hết hàng" })).toBe("409 PAYMENT_UNRESOLVED");
        expect((await refund(pending)).body.error.code).toBe("PAYMENT_NOT_REFUNDABLE");

        const [first, second] = [await paidOrder(), await paidOrder()];
        const [one, two] = [(await refund(first.paymentId)).body.data.id, (await refund(second.paymentId)).body.data.id];
        expect(await tell(`/refunds/${one}/complete`, { reference: "FT-1" })).toBe("completed");
        expect(await tell(`/refunds/${two}/complete`, { reference: "FT-1" })).toBe("409 REFERENCE_USED");
        expect(await facts(second.orderId)).toMatchObject({ state: "pending/exception", refunds: ["pending 300000.0000"], holds: ["active"] });
        for (const body of [{}, { reference: "  " }, { reference: "x".repeat(101) }]) expect(await tell(`/refunds/${two}/complete`, body)).toBe("400 INVALID_INPUT");
    });

    it("leaves the money to the owner, and the rest to the branch", async () => {
        const { orderId, paymentId } = await paidOrder();
        const other = await openTestShop(persistence);
        const [seller, manager, keeper] = [await staff("SALES_STAFF"), await staff("BRANCH_MANAGER"), await staff("INVENTORY_STAFF")];
        const refundId = (await refund(paymentId)).body.data.id;
        for (const who of [seller, manager, keeper]) {
            expect((await refund(paymentId, who)).status).toBe(403);
            expect(await tell(`/refunds/${refundId}/complete`, { reference: "X" }, who)).toBe("403 FORBIDDEN");
            expect(await tell(`/refunds/${refundId}/cancel`, {}, who)).toBe("403 FORBIDDEN");
        }
        expect(await tell(`/refunds/${refundId}/cancel`)).toBe("cancelled");
        const mine = await paidOrder();
        expect(await tell(`/orders/${mine.orderId}/exception`, { reason: "Vỡ" }, keeper)).toBe("403 FORBIDDEN");
        expect(await tell(`/orders/${mine.orderId}/exception`, { reason: "Vỡ" }, seller)).toBe("pending/exception");

        const seen = (await call("get", `/orders/${orderId}/payments`, {}, seller).expect(200)).body.data.payments;
        expect(seen).toEqual([{ id: paymentId, provider: "vnpay", status: "completed", amount: "300000.0000", transactionId: null, createdAt: expect.any(String),
            paidAt: expect.any(String), refunds: [expect.objectContaining({ id: refundId, status: "cancelled" })] }]);
        // The customer has an own page for this, and other shops see nothing.
        expect((await call("get", `/orders/${orderId}/payments`, {}, buyer.accountId)).status).toBe(401);
        const { outlet } = await stockTestShop(persistence, owner, { price: "1000", suffix: randomUUID().slice(0, 8).toUpperCase() });
        const elsewhere = await staff("BRANCH_MANAGER", outlet);
        expect((await call("get", `/orders/${orderId}/payments`, {}, elsewhere)).status).toBe(403);
        for (const [path, code] of [[`/payments/${paymentId}/refunds`, "PAYMENT_NOT_FOUND"], [`/refunds/${refundId}/cancel`, "REFUND_NOT_FOUND"]] as const) {
            expect(await tell(path, path.startsWith("/payments") ? { reason: "x" } : {}, other.accountId, other.storeId)).toBe(`404 ${code}`);
        }
        expect((await call("get", `/orders/${orderId}/payments`, {}, other.accountId, other.storeId)).status).toBe(404);
    });

    it("gives up the goods of a customer who left VNPay, once VNPay says so", async () => {
        const orderId = await place();
        const paymentId = await addPayment(orderId, "pending", { age: 20 });
        await lapse(orderId);
        expect(await expire(orderId)).toBe("skipped");
        for (const finding of [new Error("down"), { kind: "unknown" }, { kind: "found", transactionStatus: "01", amount: "300000.0000", transactionId: null },
            { kind: "found", transactionStatus: "07", amount: "300000.0000", transactionId: "9" },
            { kind: "found", transactionStatus: "00", amount: "200000.0000", transactionId: "9" }] as (Error | VnPayFinding)[]) {
            expect(await reconcile(paymentId, finding)).toEqual({ worked: true, asked: 1 });
            expect((await facts(orderId)).payments).toEqual(["pending"]);
            // It waits before it asks again.
            expect(await reconcile(paymentId, finding)).toEqual({ worked: false, asked: 0 });
            await run("UPDATE payments SET next_check_at = statement_timestamp() WHERE id = ?", [paymentId]);
        }
        expect(await reconcile(paymentId, { kind: "missing" })).toEqual({ worked: true, asked: 1 });
        expect((await facts(orderId)).payments).toEqual(["failed"]);
        expect(await expire(orderId)).toBe("expired");
        expect(await facts(orderId)).toMatchObject({ state: "cancelled/cancelled", holds: ["expired"] });
    });

    it.each([["02", 20], ["01", 60]])("counts status %s after %i minutes as not paid", async (transactionStatus, age) => {
        const orderId = await place();
        const paymentId = await addPayment(orderId, "pending", { age });
        await reconcile(paymentId, { kind: "found", transactionStatus, amount: "300000.0000", transactionId: "14000009" } as VnPayFinding);
        await lapse(orderId);
        expect(await expire(orderId)).toBe("expired");
    });

    it("records a payment whose message was lost, once, also when the message comes after all", async () => {
        const orderId = await place();
        const early = await addPayment(orderId, "pending", { age: 10 });
        expect(await reconcile(early, { kind: "missing" })).toEqual({ worked: false, asked: 0 });
        await run("UPDATE payments SET next_check_at = statement_timestamp() WHERE id = ?", [early]);
        await reconcile(early, { kind: "found", transactionStatus: "00", amount: "300000.0000" as Money, transactionId: "14000001" });
        expect((await facts(orderId)).payments).toEqual(["completed"]);
        const again = await new SequelizeVnPayPaymentCallbackV2Repository(persistence).apply({ kind: "verified", paymentId: serializeEntityId(early), transactionReference: `V2${early}`,
            amount: "300000.0000" as Money, providerTransactionId: "14000001", outcome: "completed", responseCode: "00", transactionStatus: "00",
            eventKey: `vnpay:V2${early}:14000001:00:00` });
        expect(again.kind).toBe("replayed");
        expect(await rows("SELECT id FROM payment_events WHERE payment_id = ?", [early])).toHaveLength(1);
    });

    it("lets two workers ask about a payment only once", async () => {
        const paymentId = await addPayment(await place(), "pending", { age: 20 });
        await run("UPDATE payments SET next_check_at = statement_timestamp() + INTERVAL '1 HOUR' WHERE id <> ? AND next_check_at <= statement_timestamp()", [paymentId]);
        const repository = new SequelizeUnsettledPaymentRepository(persistence);
        // Another worker holds it right now: it is left alone, and nobody waits for it.
        await db.transaction(async (transaction) => {
            await db.query("SELECT id FROM payments WHERE id = ? FOR UPDATE", { replacements: [paymentId], transaction });
            expect(await Promise.race([repository.claimNext(), new Promise((resolve) => setTimeout(resolve, 2_000, "waited"))])).toBeNull();
        });
        const claims = await Promise.all([repository.claimNext(), repository.claimNext(), repository.claimNext()]);
        expect(claims.filter(Boolean)).toHaveLength(1);
        expect(claims.find(Boolean)).toMatchObject({ storeId: owner.storeId, id: paymentId, amount: "300000.0000", configId: null });
    });

    it("asks with the merchant that signed the payment, also after the shop changed it", async () => {
        const first = await giveTestMerchant(persistence, owner);
        const merchants = new SequelizePaymentConfigRepository(persistence, testBox);
        const { configId } = (await merchants.active(owner))!;
        await giveTestMerchant(persistence, owner);
        const platform = { tmnCode: "PLATFORM", hashSecret: "platform-secret" };
        const find = vi.fn(async (): Promise<VnPayFinding> => ({ kind: "unknown" }));
        const ask = askWithItsMerchant({ merchants, platform, vnpay: { find } });
        const payment = { storeId: owner.storeId, id: serializeEntityId("77"), amount: "1.0000" as Money, createdAt: new Date(), configId };
        await ask(payment);
        await ask({ ...payment, configId: null });
        expect(find.mock.calls).toEqual([[first, payment], [platform, { ...payment, configId: null }]]);
        await expect(askWithItsMerchant({ merchants, platform: null, vnpay: { find } })({ ...payment, configId: null })).rejects.toThrow("missing");
        await expect(ask({ ...payment, storeId: (await openTestShop(persistence)).storeId })).rejects.toThrow("missing");
        expect(find).toHaveBeenCalledTimes(2);
    });

    it("goes on with the order after the second of two payments went back", async () => {
        const { orderId } = await paidOrder();
        const twice = await addPayment(orderId);
        const { id } = (await refund(twice)).body.data;
        expect(await tell(`/refunds/${id}/complete`, { reference: "FT-2" })).toBe("completed");
        expect(await facts(orderId)).toMatchObject({ state: "pending/exception", holds: ["active"] });
        expect(await tell(`/orders/${orderId}/confirm`)).toBe("confirmed/preparing");
    });

    it("opens one refund and gives the goods back once when two owners click at the same moment", async () => {
        const { orderId, paymentId } = await paidOrder();
        const opened = await Promise.all([refund(paymentId), refund(paymentId), refund(paymentId)]);
        expect(new Set(opened.map(({ status, body }) => `${status} ${body.data?.id}`)).size).toBe(1);
        const { id } = opened[0]!.body.data;
        const [handover, ...done] = await Promise.all([tell(`/orders/${orderId}/confirm`),
            tell(`/refunds/${id}/complete`, { reference: "FT-7" }), tell(`/refunds/${id}/complete`, { reference: "FT-7" })]);
        expect(done).toEqual(["completed", "completed"]);
        expect(handover).toMatch(/^409 /);
        expect(await facts(orderId)).toMatchObject({ state: "cancelled/cancelled", refunds: ["completed 300000.0000"], holds: ["released"] });
    });

    it("O4: money that comes after the order was cancelled is recorded and can only go back", async () => {
        const orderId = await place();
        const paymentId = await addPayment(orderId, "pending", { age: 60 });
        await reconcile(paymentId, { kind: "missing" });
        await lapse(orderId);
        expect(await expire(orderId)).toBe("expired");
        await new SequelizeVnPayPaymentCallbackV2Repository(persistence).apply({ kind: "verified", paymentId: serializeEntityId(paymentId), transactionReference: `V2${paymentId}`,
            amount: "300000.0000" as Money, providerTransactionId: "14000002", outcome: "completed", responseCode: "00", transactionStatus: "00", eventKey: `vnpay:V2${paymentId}:14000002:00:00` });
        expect(await facts(orderId)).toMatchObject({ state: "cancelled/cancelled", payments: ["completed"], holds: ["expired"] });
        const { id } = (await refund(paymentId).expect(200)).body.data;
        expect((await facts(orderId)).state).toBe("cancelled/cancelled");
        expect(await tell(`/refunds/${id}/complete`, { reference: "FT-9" })).toBe("completed");
        expect(await facts(orderId)).toMatchObject({ state: "cancelled/cancelled", refunds: ["completed 300000.0000"], holds: ["expired"], history: ["pending/unfulfilled", "cancelled/cancelled"] });
    });
});
