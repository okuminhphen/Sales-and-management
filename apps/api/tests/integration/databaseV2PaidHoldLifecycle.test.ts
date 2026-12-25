import { createHmac, randomUUID } from "node:crypto";
import { QueryTypes, type Sequelize } from "sequelize";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { env } from "../../src/config/env.js";
import { createV2Sequelize } from "../../src/database/v2/connection.js";
import { runV2Migrations } from "../../src/database/v2/migrate.js";
import { createSalesV2Persistence } from "../../src/database/v2/models.js";
import { OrderCheckoutV2Service } from "../../src/modules/commerce/application/order-checkout-v2.service.js";
import { OrderConfirmationV2Service } from "../../src/modules/commerce/application/order-confirmation-v2.service.js";
import { OrderCancellationV2Service } from "../../src/modules/commerce/application/order-cancellation-v2.service.js";
import { SequelizeOrderCheckoutV2Repository } from "../../src/modules/commerce/persistence/order-checkout-v2.repository.js";
import { SequelizeOrderConfirmationV2Repository } from "../../src/modules/commerce/persistence/order-confirmation-v2.repository.js";
import { SequelizeOrderCancellationV2Repository } from "../../src/modules/commerce/persistence/order-cancellation-v2.repository.js";
import type { V2AccessContext } from "../../src/modules/identity-access/application/access-context.js";
import { SequelizeInventoryReservationExpiryV2Repository } from "../../src/modules/inventory-transfer/persistence/inventory-reservation-expiry-v2.repository.js";
import { VnPayAttemptV2Service } from "../../src/modules/payment/application/vnpay-attempt-v2.service.js";
import { VnPayPaymentCallbackV2Service } from "../../src/modules/payment/application/vnpay-payment-callback-v2.service.js";
import { VnPayGatewayV2 } from "../../src/infrastructure/payment/vnpay-gateway-v2.js";
import type { ApplyVnPayCallback } from "../../src/modules/payment/application/vnpay-payment-callback-v2.service.js";
import { SequelizeVnPayAttemptV2Repository } from "../../src/modules/payment/persistence/vnpay-attempt-v2.repository.js";
import { SequelizeVnPayPaymentCallbackV2Repository } from "../../src/modules/payment/persistence/vnpay-payment-callback-v2.repository.js";
import { serializeEntityId } from "../../src/shared/contracts/database-scalars.js";
import { HAPPYSHOP, HAPPYSHOP_PROFILE } from "./support/happyshop.js";

/** Fixtures without a shop land in happyshop, the first shop of every database. */
const happyshop = { storeId: "1" };

describe.skipIf(process.env.RUN_DATABASE_V2_TESTS !== "true")("V2 prepaid pickup hold lifecycle on PostgreSQL", () => {
    let db: Sequelize;
    let checkout: OrderCheckoutV2Service;
    let confirmation: OrderConfirmationV2Service;
    let cancellation: OrderCancellationV2Service;
    let signedCallbacks: VnPayPaymentCallbackV2Service;
    let attempts: VnPayAttemptV2Service;
    let callbacks: SequelizeVnPayPaymentCallbackV2Repository;
    let expiry: SequelizeInventoryReservationExpiryV2Repository;
    let buyer: V2AccessContext;
    let manager: V2AccessContext;
    let branchId: string;
    let variantId: string;
    let methodId: string;
    let voucherCode: string;
    const suffix = randomUUID().replaceAll("-", "").slice(0, 12);

    const one = async <Row extends object>(sql: string, replacements: unknown[] = []): Promise<Row> => {
        const rows = await db.query<Row>(sql, { replacements, type: QueryTypes.SELECT });
        if (!rows[0]) throw new Error("Missing prepaid pickup fixture.");
        return rows[0];
    };

    const createPickup = async (label: string, useVoucher = false) => {
        const result = await checkout.checkoutOnlinePickup(buyer, {
            checkoutKey: `paid-hold:${suffix}:${label}`, branchId, voucherCode: useVoucher ? voucherCode : null,
            recipientName: "Paid hold test buyer", recipientPhone: "0900000000",
            items: [{ variantId, quantity: 1 }],
        });
        expect(result.kind).toBe("created");
        if (result.kind !== "created") throw new Error(`Pickup fixture failed: ${result.kind}`);
        const hold = await one<{ id: string }>(`SELECT r.id FROM inventory_reservations r
            JOIN order_items oi ON oi.id = r.order_item_id WHERE oi.order_id = ?`, [result.orderId]);
        return { orderId: result.orderId, holdId: serializeEntityId(hold.id) };
    };

    const advancePastPaymentDeadline = async (holdId: string) => {
        // Simulate elapsed time, not application recovery: never move the deadline forward.
        await db.query("UPDATE inventory_reservations SET expires_at = statement_timestamp() - INTERVAL '1 MINUTE' WHERE id = ?",
            { replacements: [holdId] });
    };

    const reservePayment = async (orderId: string) => {
        const result = await attempts.reserve(buyer, { orderId, requestKey: `attempt-${randomUUID()}` });
        expect(result.kind).toBe("created");
        if (result.kind !== "created") throw new Error(`Payment fixture failed: ${result.kind}`);
        return result;
    };

    const verifiedSuccess = (payment: Awaited<ReturnType<typeof reservePayment>>): ApplyVnPayCallback => ({
        kind: "verified", paymentId: payment.paymentId, transactionReference: `V2${payment.paymentId}`,
        amount: payment.amount, providerTransactionId: `paid-hold-${payment.paymentId}`,
        outcome: "completed", responseCode: "00", transactionStatus: "00",
        eventKey: `vnpay:paid-hold:${payment.paymentId}`,
    });

    // Synthetic merchant credentials exercise real signature validation locally;
    // this does not contact VNPay or claim merchant sandbox/live validation.
    const signedPayload = (payment: Awaited<ReturnType<typeof reservePayment>>, outcome: "completed" | "failed") => {
        const fields = {
            vnp_TmnCode: "AORD02TEST", vnp_Amount: (BigInt(payment.amount.split(".")[0]) * 100n).toString(),
            vnp_TxnRef: `V2${payment.paymentId}`, vnp_ResponseCode: outcome === "completed" ? "00" : "24",
            vnp_TransactionStatus: outcome === "completed" ? "00" : "02",
            vnp_TransactionNo: outcome === "completed" ? `8${payment.paymentId}` : "",
        };
        const canonical = new URLSearchParams(Object.fromEntries(Object.entries(fields)
            .sort(([left], [right]) => left.localeCompare(right)))).toString();
        return { ...fields, vnp_SecureHash: createHmac("sha512", "aord02-local-test-secret")
            .update(canonical, "utf8").digest("hex") };
    };

    const assertCancellationInvariants = async (orderId: string, cancelled: boolean) => {
        const status = cancelled ? "cancelled" : "pending";
        expect(await one<{ status: string; fulfillmentStatus: string }>(
            "SELECT status, fulfillment_status AS \"fulfillmentStatus\" FROM orders WHERE id = ?", [orderId]))
            .toEqual({ status, fulfillmentStatus: cancelled ? "cancelled" : "unfulfilled" });
        expect((await one<{ status: string }>(`SELECT r.status FROM inventory_reservations r
            JOIN order_items oi ON oi.id = r.order_item_id WHERE oi.order_id = ?`, [orderId])).status)
            .toBe(cancelled ? "released" : "active");
        expect((await one<{ status: string }>("SELECT status FROM voucher_redemptions WHERE order_id = ?", [orderId])).status)
            .toBe(cancelled ? "released" : "reserved");
        expect((await one<{ stock: number }>("SELECT stock FROM inventories WHERE branch_id = ? AND product_variant_id = ?",
            [branchId, variantId])).stock).toBe(100);
        for (const table of ["inventory_movements", "refunds"]) {
            const query = table === "inventory_movements"
                ? "SELECT COUNT(*) AS n FROM inventory_movements m JOIN order_items oi ON oi.id = m.order_item_id WHERE oi.order_id = ?"
                : "SELECT COUNT(*) AS n FROM refunds r JOIN payments p ON p.id = r.payment_id WHERE p.order_id = ?";
            expect(Number((await one<{ n: string }>(query, [orderId])).n)).toBe(0);
        }
        expect(Number((await one<{ n: string }>("SELECT COUNT(*) AS n FROM order_status_history WHERE order_id = ? AND to_status = 'cancelled'", [orderId])).n))
            .toBe(cancelled ? 1 : 0);
        expect(Number((await one<{ n: string }>("SELECT COUNT(*) AS n FROM outbox_events WHERE aggregate_type = 'order' AND aggregate_id = ? AND event_type = 'commerce.order.cancelled'", [orderId])).n))
            .toBe(cancelled ? 1 : 0);
        if (cancelled) {
            expect(await one<{ actor: string; reason: string }>(
                "SELECT cancelled_by_account_id AS actor, cancellation_reason AS reason FROM orders WHERE id = ?", [orderId]))
                .toEqual({ actor: manager.accountId, reason: "AORD02 cancellation" });
            expect(await one<{ fromStatus: string; toStatus: string; actor: string; note: string }>(
                `SELECT from_status AS "fromStatus", to_status AS "toStatus", changed_by_account_id AS actor, note
                 FROM order_status_history WHERE order_id = ? AND to_status = 'cancelled'`, [orderId]))
                .toEqual({ fromStatus: "pending", toStatus: "cancelled", actor: manager.accountId, note: "AORD02 cancellation" });
            const event = await one<{ payload: string }>(
                `SELECT CAST(payload AS TEXT) AS payload FROM outbox_events
                 WHERE aggregate_type = 'order' AND aggregate_id = ? AND event_type = 'commerce.order.cancelled'`, [orderId]);
            expect(JSON.parse(event.payload)).toEqual({ orderId, branchId });
        }
    };

    const addPayment = async (orderId: string, status: string, amount: string) => {
        await db.query(`INSERT INTO payments (store_id, order_id, payment_method_id, provider, merchant_reference,
            amount, status, paid_at, created_at, updated_at)
            VALUES (${HAPPYSHOP}, ?, ?, 'test', ?, ?, ?, CASE WHEN ? = 'completed' THEN statement_timestamp() ELSE NULL END,
                statement_timestamp(), statement_timestamp())`, {
            replacements: [orderId, methodId, `paid-hold:${randomUUID()}`, amount, status, status],
        });
    };

    const assertPendingActive = async (orderId: string, holdId: string) => {
        expect(await one<{ status: string }>("SELECT status FROM orders WHERE id = ?", [orderId]))
            .toEqual({ status: "pending" });
        expect(await one<{ status: string; confirmedAt: Date | null }>(
            "SELECT status, confirmed_at AS \"confirmedAt\" FROM inventory_reservations WHERE id = ?", [holdId]))
            .toEqual({ status: "active", confirmedAt: null });
    };

    beforeAll(async () => {
        const target = env.V2_MIGRATIONS_TARGET_DATABASE;
        if (!target?.endsWith("_test")) throw new Error("Explicit _test database required before any write.");
        if (target !== env.DATABASE_NAME) throw new Error("Migration and runtime test database must match before any write.");
        await runV2Migrations("up");
        db = createV2Sequelize(target);
        await db.authenticate();
        expect((await one<{ name: string }>("SELECT current_database() AS name")).name).toBe(target);
        expect(Number((await one<{ zone: string }>("SELECT EXTRACT(TIMEZONE FROM now()) AS zone")).zone)).toBe(0);
        const persistence = createSalesV2Persistence(db);
        checkout = new OrderCheckoutV2Service({ repository: new SequelizeOrderCheckoutV2Repository(persistence) });
        confirmation = new OrderConfirmationV2Service({ repository: new SequelizeOrderConfirmationV2Repository(persistence) });
        cancellation = new OrderCancellationV2Service({ repository: new SequelizeOrderCancellationV2Repository(persistence) });
        attempts = new VnPayAttemptV2Service({ repository: new SequelizeVnPayAttemptV2Repository(persistence) });
        callbacks = new SequelizeVnPayPaymentCallbackV2Repository(persistence);
        signedCallbacks = new VnPayPaymentCallbackV2Service({ repository: callbacks, gateway: new VnPayGatewayV2({
            tmnCode: "AORD02TEST", hashSecret: "aord02-local-test-secret",
            paymentUrl: "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html",
            returnUrl: "http://localhost/aord02-test-return",
        }) });
        expiry = new SequelizeInventoryReservationExpiryV2Repository(persistence);

        const email = `paid-hold-${suffix}@example.test`;
        await db.query("INSERT INTO accounts (email, status, created_at, updated_at) VALUES (?, 'active', statement_timestamp(), statement_timestamp())",
            { replacements: [email] });
        const accountId = (await one<{ id: string }>("SELECT id FROM accounts WHERE email = ?", [email])).id;
        await db.query(`INSERT INTO customers (store_id, account_id, full_name, status, loyalty_points, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, 'Paid hold buyer', 'active', 0, statement_timestamp(), statement_timestamp())`,
            { replacements: [accountId] });
        const customerId = (await one<{ id: string }>("SELECT id FROM customers WHERE account_id = ?", [accountId])).id;
        buyer = { accountId, storeId: "1", customerId, employeeId: null, grants: [] };
        manager = { accountId, storeId: "1", customerId: null, employeeId: null,
            grants: [{ roleCode: "SUPER_ADMIN", scope: { type: "global" }, permissions: ["order.manage.global"] }] };
        await db.query(`INSERT INTO branches (store_id, code, name, address, type, pickup_enabled, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, 'Paid hold branch', 'Test', 'branch', TRUE, statement_timestamp(), statement_timestamp())`,
            { replacements: [`PH-${suffix.toUpperCase()}`] });
        branchId = (await one<{ id: string }>("SELECT id FROM branches WHERE code = ?", [`PH-${suffix.toUpperCase()}`])).id;
        await db.query(`INSERT INTO categories (store_id, catalog_profile_id, code, name, slug, created_at, updated_at) VALUES (${HAPPYSHOP}, ${HAPPYSHOP_PROFILE}, ?, 'Paid hold category', ?, statement_timestamp(), statement_timestamp())`,
            { replacements: [`PH-${suffix.toUpperCase()}`, `paid-hold-${suffix}`] });
        const categoryId = (await one<{ id: string }>("SELECT id FROM categories WHERE code = ?", [`PH-${suffix.toUpperCase()}`])).id;
        await db.query(`INSERT INTO products (store_id, category_id, name, slug, base_price, status, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, 'Paid hold product', ?, '100.0000', 'active', statement_timestamp(), statement_timestamp())`,
            { replacements: [categoryId, `paid-hold-product-${suffix}`] });
        const productId = (await one<{ id: string }>("SELECT id FROM products WHERE slug = ?", [`paid-hold-product-${suffix}`])).id;
        await db.query("INSERT INTO sizes (name, created_at, updated_at) VALUES (?, statement_timestamp(), statement_timestamp())",
            { replacements: [`PH-${suffix.toUpperCase()}`] });
        const sizeId = (await one<{ id: string }>("SELECT id FROM sizes WHERE name = ?", [`PH-${suffix.toUpperCase()}`])).id;
        await db.query(`INSERT INTO product_variants (store_id, product_id, option_key, sku, status, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, ?, ?, 'active', statement_timestamp(), statement_timestamp())`,
            { replacements: [productId, sizeId, `PH-${suffix.toUpperCase()}`] });
        variantId = (await one<{ id: string }>("SELECT id FROM product_variants WHERE sku = ?", [`PH-${suffix.toUpperCase()}`])).id;
        await db.query(`INSERT INTO inventories (store_id, branch_id, product_variant_id, stock, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, ?, 100, statement_timestamp(), statement_timestamp())`,
            { replacements: [branchId, variantId] });
        await db.query("INSERT INTO payment_methods (code, name, is_active, created_at, updated_at) VALUES ('VNPAY', 'VNPAY', TRUE, statement_timestamp(), statement_timestamp()) ON CONFLICT (code) DO NOTHING");
        methodId = (await one<{ id: string }>("SELECT id FROM payment_methods WHERE code = 'VNPAY'")).id;
        voucherCode = `PH-${suffix.toUpperCase()}`;
        await db.query(`INSERT INTO vouchers (store_id, code, discount_type, discount_value, min_order_amount,
            applies_to_channel, branch_scope, starts_at, ends_at, status, created_at, updated_at)
            VALUES (${HAPPYSHOP}, ?, 'fixed', '10.0000', '0.0000', 'online', 'all', statement_timestamp() - INTERVAL '1 DAY',
            statement_timestamp() + INTERVAL '1 DAY', 'active', statement_timestamp(), statement_timestamp())`,
        { replacements: [voucherCode] });
    });
    afterAll(async () => {
        if (!db) return;
        try {
            // Remove only this run's UUID-scoped fixtures, including those left by
            // a failed assertion. Never truncate a shared test/reference table.
            await db.transaction(async (transaction) => {
                const replacements = [`paid-hold:${suffix}:%`];
                for (const sql of [
                    "DELETE FROM voucher_redemptions v USING orders o WHERE o.id = v.order_id AND o.checkout_key LIKE ?",
                    "DELETE FROM payment_events e USING payments p, orders o WHERE p.id = e.payment_id AND o.id = p.order_id AND o.checkout_key LIKE ?",
                    "DELETE FROM payments p USING orders o WHERE o.id = p.order_id AND o.checkout_key LIKE ?",
                    "DELETE FROM order_status_history h USING orders o WHERE o.id = h.order_id AND o.checkout_key LIKE ?",
                    "DELETE FROM outbox_events e USING orders o WHERE o.id::text = e.aggregate_id AND e.aggregate_type = 'order' AND o.checkout_key LIKE ?",
                    "DELETE FROM inventory_reservations r USING order_items oi, orders o WHERE oi.id = r.order_item_id AND o.id = oi.order_id AND o.checkout_key LIKE ?",
                    "DELETE FROM order_items oi USING orders o WHERE o.id = oi.order_id AND o.checkout_key LIKE ?",
                    "DELETE FROM orders WHERE checkout_key LIKE ?",
                ]) await db.query(sql, { replacements, transaction });
                await db.query("DELETE FROM vouchers WHERE code IN (?, ?)", { replacements: [voucherCode, `${voucherCode}-ZERO`], transaction });
                await db.query("DELETE FROM inventories i USING branches b WHERE b.id = i.branch_id AND b.code = ?",
                    { replacements: [`PH-${suffix.toUpperCase()}`], transaction });
                await db.query("DELETE FROM product_variants WHERE sku = ?", { replacements: [`PH-${suffix.toUpperCase()}`], transaction });
                await db.query("DELETE FROM products WHERE slug = ?", { replacements: [`paid-hold-product-${suffix}`], transaction });
                await db.query("DELETE FROM categories WHERE code = ?", { replacements: [`PH-${suffix.toUpperCase()}`], transaction });
                await db.query("DELETE FROM sizes WHERE name = ?", { replacements: [`PH-${suffix.toUpperCase()}`], transaction });
                await db.query("DELETE FROM branches WHERE code = ?", { replacements: [`PH-${suffix.toUpperCase()}`], transaction });
                await db.query("DELETE FROM customers c USING accounts a WHERE a.id = c.account_id AND a.email = ?",
                    { replacements: [`paid-hold-${suffix}@example.test`], transaction });
                await db.query("DELETE FROM accounts WHERE email = ?",
                    { replacements: [`paid-hold-${suffix}@example.test`], transaction });
            });
        } finally { await db.close(); }
    });

    it("keeps a fully discounted pickup reserved beyond the payment deadline without a provider payment", async () => {
        const zeroVoucherCode = `${voucherCode}-ZERO`;
        await db.query(`INSERT INTO vouchers (store_id, code, discount_type, discount_value, min_order_amount,
            applies_to_channel, branch_scope, starts_at, ends_at, status, created_at, updated_at)
            VALUES (${HAPPYSHOP}, ?, 'fixed', '100.0000', '0.0000', 'online', 'all', statement_timestamp() - INTERVAL '1 DAY',
            statement_timestamp() + INTERVAL '1 DAY', 'active', statement_timestamp(), statement_timestamp())`,
        { replacements: [zeroVoucherCode] });
        const result = await checkout.checkoutOnlinePickup(buyer, {
            checkoutKey: `paid-hold:${suffix}:zero`, branchId, voucherCode: zeroVoucherCode,
            recipientName: "Zero total test buyer", recipientPhone: "0900000000",
            items: [{ variantId, quantity: 1 }],
        });
        expect(result.kind).toBe("created");
        if (result.kind !== "created") throw new Error(`Zero total fixture failed: ${result.kind}`);
        const { orderId } = result;
        expect((await one<{ total: string }>("SELECT total_amount AS total FROM orders WHERE id = ?", [orderId])).total).toBe("0.0000");
        const holdId = serializeEntityId((await one<{ id: string }>(`SELECT r.id FROM inventory_reservations r
            JOIN order_items oi ON oi.id = r.order_item_id WHERE oi.order_id = ?`, [orderId])).id);
        await advancePastPaymentDeadline(holdId);
        expect(await expiry.expireCandidate(happyshop, holdId)).toEqual({ kind: "skipped" });
        await assertPendingActive(orderId, holdId);
        expect(await confirmation.confirm(manager, orderId)).toEqual({ kind: "confirmed", orderId });
        expect(await one<{ status: string; confirmedAt: Date | null; expiresAt: Date | null }>(
            "SELECT status, confirmed_at AS \"confirmedAt\", expires_at AS \"expiresAt\" FROM inventory_reservations WHERE id = ?", [holdId]))
            .toEqual({ status: "active", confirmedAt: expect.any(Date), expiresAt: null });
        expect(Number((await one<{ n: string }>("SELECT COUNT(*) AS n FROM payments WHERE order_id = ?", [orderId])).n)).toBe(0);
        expect((await one<{ stock: number }>("SELECT stock FROM inventories WHERE branch_id = ? AND product_variant_id = ?", [branchId, variantId])).stock).toBe(100);
    });

    it("confirms a fully verified paid pickup after its deadline and replays without duplicate history or events", async () => {
        const { orderId, holdId } = await createPickup("paid");
        const payment = await reservePayment(orderId);
        const callback = verifiedSuccess(payment);
        expect(await callbacks.apply(callback)).toEqual({ kind: "processed", paymentId: payment.paymentId, status: "completed" });
        await advancePastPaymentDeadline(holdId);
        expect(await expiry.expireCandidate(happyshop, holdId)).toEqual({ kind: "skipped" });
        expect(await confirmation.confirm(manager, orderId)).toEqual({ kind: "confirmed", orderId });
        expect(await confirmation.confirm(manager, orderId)).toEqual({ kind: "replayed", orderId });
        expect(await callbacks.apply(callback)).toEqual({ kind: "replayed", paymentId: payment.paymentId, status: "completed" });
        const hold = await one<{ status: string; confirmedAt: Date | null; expiresAt: Date | null }>(
            "SELECT status, confirmed_at AS \"confirmedAt\", expires_at AS \"expiresAt\" FROM inventory_reservations WHERE id = ?", [holdId]);
        expect(hold.status).toBe("active");
        expect(hold.confirmedAt).toBeInstanceOf(Date);
        expect(hold.expiresAt).toBeNull();
        expect(Number((await one<{ n: string }>("SELECT COUNT(*) AS n FROM order_status_history WHERE order_id = ? AND to_status = 'confirmed'", [orderId])).n)).toBe(1);
        expect(Number((await one<{ n: string }>("SELECT COUNT(*) AS n FROM outbox_events WHERE aggregate_type = 'order' AND aggregate_id = ? AND event_type = 'commerce.order.confirmed'", [orderId])).n)).toBe(1);
        expect(Number((await one<{ n: string }>("SELECT COUNT(*) AS n FROM payment_events WHERE payment_id = ?", [payment.paymentId])).n)).toBe(1);
    });

    it("AORD02 serializes staff cancellation with a signed successful callback without releasing stock or voucher", async () => {
        const { orderId } = await createPickup("cancel-success-race", true);
        const payment = await reservePayment(orderId);
        const payload = signedPayload(payment, "completed");
        const [cancelled, paid] = await Promise.all([
            cancellation.cancel(manager, orderId, "AORD02 cancellation"), signedCallbacks.handle(payload),
        ]);
        expect(cancelled).toEqual({ kind: "payment_unresolved" });
        expect(paid).toEqual({ kind: "processed", paymentId: payment.paymentId, status: "completed" });
        expect(await signedCallbacks.handle(payload)).toEqual({ kind: "replayed", paymentId: payment.paymentId, status: "completed" });
        expect(await one<{ status: string; amount: string; paidAt: Date | null }>(
            "SELECT status, amount, paid_at AS \"paidAt\" FROM payments WHERE id = ?", [payment.paymentId]))
            .toEqual({ status: "completed", amount: "90.0000", paidAt: expect.any(Date) });
        await assertCancellationInvariants(orderId, false);
        expect(Number((await one<{ n: string }>("SELECT COUNT(*) AS n FROM payment_events WHERE payment_id = ?", [payment.paymentId])).n)).toBe(1);
    });

    it("AORD02 serializes terminal failure against cancellation and releases each hold and voucher once on retry", async () => {
        const { orderId } = await createPickup("cancel-failure-race", true);
        const payment = await reservePayment(orderId);
        const payload = signedPayload(payment, "failed");
        const [cancelled, failed] = await Promise.all([
            cancellation.cancel(manager, orderId, "AORD02 cancellation"), signedCallbacks.handle(payload),
        ]);
        expect(["payment_unresolved", "cancelled"]).toContain(cancelled.kind);
        expect(failed).toEqual({ kind: "processed", paymentId: payment.paymentId, status: "failed" });
        expect(await cancellation.cancel(manager, orderId, "AORD02 cancellation"))
            .toEqual({ kind: cancelled.kind === "cancelled" ? "replayed" : "cancelled", orderId });
        expect(await cancellation.cancel(manager, orderId, "AORD02 cancellation")).toEqual({ kind: "replayed", orderId });
        expect(await signedCallbacks.handle(payload)).toEqual({ kind: "replayed", paymentId: payment.paymentId, status: "failed" });
        expect(await one<{ status: string; paidAt: Date | null }>(
            "SELECT status, paid_at AS \"paidAt\" FROM payments WHERE id = ?", [payment.paymentId]))
            .toEqual({ status: "failed", paidAt: null });
        await assertCancellationInvariants(orderId, true);
        expect(Number((await one<{ n: string }>("SELECT COUNT(*) AS n FROM payment_events WHERE payment_id = ?", [payment.paymentId])).n)).toBe(1);
    });

    it.each(["cancel-first", "success-first", "concurrent"] as const)(
        "AORD02 keeps terminal provider facts and cancellation invariants when late success is %s", async (ordering) => {
            const { orderId } = await createPickup(`late-success-${ordering}`, true);
            const payment = await reservePayment(orderId);
            expect(await signedCallbacks.handle(signedPayload(payment, "failed")))
                .toMatchObject({ kind: "processed", status: "failed" });
            const success = signedPayload(payment, "completed");
            let cancelled: Awaited<ReturnType<typeof cancellation.cancel>>;
            let paid: Awaited<ReturnType<typeof signedCallbacks.handle>>;
            if (ordering === "cancel-first") {
                cancelled = await cancellation.cancel(manager, orderId, "AORD02 cancellation");
                paid = await signedCallbacks.handle(success);
                expect(cancelled.kind).toBe("cancelled");
            } else if (ordering === "success-first") {
                paid = await signedCallbacks.handle(success);
                cancelled = await cancellation.cancel(manager, orderId, "AORD02 cancellation");
                expect(cancelled.kind).toBe("payment_unresolved");
            } else {
                [cancelled, paid] = await Promise.all([
                    cancellation.cancel(manager, orderId, "AORD02 cancellation"), signedCallbacks.handle(success),
                ]);
                expect(["cancelled", "payment_unresolved"]).toContain(cancelled.kind);
            }
            expect(paid).toEqual({ kind: "processed", paymentId: payment.paymentId, status: "completed" });
            expect(await signedCallbacks.handle(success)).toEqual({ kind: "replayed", paymentId: payment.paymentId, status: "completed" });
            expect((await one<{ status: string; paidAt: Date | null }>("SELECT status, paid_at AS \"paidAt\" FROM payments WHERE id = ?", [payment.paymentId])))
                .toEqual({ status: "completed", paidAt: expect.any(Date) });
            expect(Number((await one<{ n: string }>("SELECT COUNT(*) AS n FROM payment_events WHERE payment_id = ?", [payment.paymentId])).n)).toBe(2);
            // Provider facts never implicitly uncancel an order, reclaim a released
            // voucher/hold, move stock or invent a refund under the existing policy.
            await assertCancellationInvariants(orderId, cancelled.kind === "cancelled");
        });

    it("serializes expired paid confirmation against the expiry worker without releasing the hold", async () => {
        const { orderId, holdId } = await createPickup("race");
        const payment = await reservePayment(orderId);
        await callbacks.apply(verifiedSuccess(payment));
        await advancePastPaymentDeadline(holdId);
        const [confirmed, expired] = await Promise.all([
            confirmation.confirm(manager, orderId), expiry.expireCandidate(happyshop, holdId),
        ]);
        expect(confirmed).toEqual({ kind: "confirmed", orderId });
        expect(expired).toEqual({ kind: "skipped" });
        expect((await one<{ status: string }>("SELECT status FROM inventory_reservations WHERE id = ?", [holdId])).status).toBe("active");
    });

    it("accepts a verified late callback while an unknown attempt still protects the active hold", async () => {
        const { orderId, holdId } = await createPickup("late-callback");
        const payment = await reservePayment(orderId);
        await advancePastPaymentDeadline(holdId);
        expect(await expiry.expireCandidate(happyshop, holdId)).toEqual({ kind: "skipped" });
        expect(await callbacks.apply(verifiedSuccess(payment))).toMatchObject({ kind: "processed", status: "completed" });
        expect(await confirmation.confirm(manager, orderId)).toEqual({ kind: "confirmed", orderId });
    });

    it("does not confirm an unpaid overdue pickup and expires its hold once without moving stock", async () => {
        const { orderId, holdId } = await createPickup("unpaid");
        await advancePastPaymentDeadline(holdId);
        expect(await confirmation.confirm(manager, orderId)).toEqual({ kind: "payment_not_settled" });
        await assertPendingActive(orderId, holdId);
        expect(await expiry.expireCandidate(happyshop, holdId)).toEqual({ kind: "expired" });
        expect(await expiry.expireCandidate(happyshop, holdId)).toEqual({ kind: "skipped" });
        expect((await one<{ stock: number }>("SELECT stock FROM inventories WHERE branch_id = ? AND product_variant_id = ?", [branchId, variantId])).stock).toBe(100);
        expect(Number((await one<{ n: string }>(`SELECT COUNT(*) AS n FROM inventory_movements m
            JOIN order_items oi ON oi.id = m.order_item_id WHERE oi.order_id = ?`, [orderId])).n)).toBe(0);
    });

    it("protects a partially paid overdue hold but never treats it as fully settled", async () => {
        const { orderId, holdId } = await createPickup("partial");
        await addPayment(orderId, "completed", "40.0000");
        await advancePastPaymentDeadline(holdId);
        expect(await confirmation.confirm(manager, orderId)).toEqual({ kind: "payment_not_settled" });
        expect(await expiry.expireCandidate(happyshop, holdId)).toEqual({ kind: "skipped" });
        await assertPendingActive(orderId, holdId);
    });

    it.each(["pending", "processing"])("does not expire or confirm an overdue hold with a %s payment", async (status) => {
        const { orderId, holdId } = await createPickup(`unknown-${status}`);
        await addPayment(orderId, status, "100.0000");
        await advancePastPaymentDeadline(holdId);
        expect(await confirmation.confirm(manager, orderId)).toEqual({ kind: "payment_not_settled" });
        expect(await expiry.expireCandidate(happyshop, holdId)).toEqual({ kind: "skipped" });
        await assertPendingActive(orderId, holdId);
    });

    it.each(["pending", "processing"])("rejects confirmation despite full completed money when another attempt remains %s", async (status) => {
        const { orderId, holdId } = await createPickup(`settled-with-${status}`);
        const payment = await reservePayment(orderId);
        await callbacks.apply(verifiedSuccess(payment));
        // Explicit inconsistent legacy/provider state: confirmation must fail closed,
        // even though normal attempt allocation prevents creating this combination.
        await addPayment(orderId, status, "1.0000");
        expect(await confirmation.confirm(manager, orderId)).toEqual({ kind: "payment_not_settled" });
        await assertPendingActive(orderId, holdId);
        await advancePastPaymentDeadline(holdId);
        expect(await expiry.expireCandidate(happyshop, holdId)).toEqual({ kind: "skipped" });
    });

    it.each(["released", "expired"])("never resurrects a %s hold merely because the payment completed", async (status) => {
        const { orderId, holdId } = await createPickup(`finalized-${status}`);
        const payment = await reservePayment(orderId);
        await callbacks.apply(verifiedSuccess(payment));
        await advancePastPaymentDeadline(holdId);
        await db.query("UPDATE inventory_reservations SET status = ?, released_at = statement_timestamp() WHERE id = ?",
            { replacements: [status, holdId] });
        const result = await confirmation.confirm(manager, orderId);
        expect(["confirmed", "replayed"]).not.toContain(result.kind);
        expect((await one<{ status: string }>("SELECT status FROM orders WHERE id = ?", [orderId])).status).toBe("pending");
        expect((await one<{ status: string }>("SELECT status FROM inventory_reservations WHERE id = ?", [holdId])).status).toBe(status);
        expect(Number((await one<{ n: string }>("SELECT COUNT(*) AS n FROM order_status_history WHERE order_id = ? AND to_status = 'confirmed'", [orderId])).n)).toBe(0);
    });
});
