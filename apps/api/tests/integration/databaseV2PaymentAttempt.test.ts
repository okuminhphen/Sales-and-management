import crypto from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { QueryTypes, Sequelize } from "sequelize";
import { env } from "../../src/config/env.js";
import { runV2Migrations } from "../../src/database/v2/migrate.js";
import { createSalesV2Persistence } from "../../src/database/v2/models.js";
import { VnPayAttemptV2Service } from "../../src/modules/payment/application/vnpay-attempt-v2.service.js";
import type { VnPayCallback } from "../../src/modules/payment/application/vnpay-gateway.port.js";
import { VnPayPaymentCallbackV2Service } from "../../src/modules/payment/application/vnpay-payment-callback-v2.service.js";
import { SequelizeVnPayAttemptV2Repository } from "../../src/modules/payment/persistence/vnpay-attempt-v2.repository.js";
import { SequelizeVnPayPaymentCallbackV2Repository } from "../../src/modules/payment/persistence/vnpay-payment-callback-v2.repository.js";
import type { V2AccessContext } from "../../src/modules/identity-access/application/access-context.js";
import { serializeMoney } from "../../src/shared/contracts/database-scalars.js";
import { HAPPYSHOP, HAPPYSHOP_PROFILE } from "./support/happyshop.js";

describe.skipIf(process.env.RUN_DATABASE_V2_TESTS !== "true")("V2 VNPay attempt reservation on PostgreSQL", () => {
    let db: Sequelize;
    let service: VnPayAttemptV2Service;
    let callbacks: VnPayPaymentCallbackV2Service;
    let nextCallback: VnPayCallback;
    let buyer: V2AccessContext;
    let branchId: string;
    let methodId: string;
    let variantId: string;
    let inventoryId: string;
    const suffix = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
    const one = async <Row extends object>(sql: string, replacements: unknown[] = []): Promise<Row> => {
        const rows = await db.query<Row>(sql, { replacements, type: QueryTypes.SELECT });
        if (!rows[0]) throw new Error("Missing payment attempt fixture.");
        return rows[0];
    };
    const createOrder = async (code: string, totalAmount = "100.0000", withHold = true): Promise<string> => {
        await db.query(`INSERT INTO orders (store_id, code, checkout_key, customer_id, fulfillment_branch_id,
            created_by_account_id, channel, fulfillment_type, fulfillment_status, status,
            subtotal_amount, discount_amount, shipping_fee, total_amount, placed_at, created_at, updated_at)
            VALUES (${HAPPYSHOP}, ?, ?, ?, ?, ?, 'online', 'store_pickup', 'unfulfilled', 'pending',
                ?, '0.0000', '0.0000', ?, statement_timestamp(), statement_timestamp(), statement_timestamp())`, {
            replacements: [code, code, buyer.customerId, branchId, buyer.accountId, totalAmount, totalAmount],
        });
        const orderId = (await one<{ id: string }>("SELECT id FROM orders WHERE code = ?", [code])).id;
        await db.query(`INSERT INTO order_items (store_id, order_id, product_variant_id, sku_snapshot,
            product_name_snapshot, options_snapshot, unit_price, quantity, line_total, created_at)
            VALUES (${HAPPYSHOP}, ?, ?, 'VNP-SKU', 'VNPay product', '[{"code":"size","label":"Cỡ","value":"M"}]', ?, 1, ?, statement_timestamp())`, {
            replacements: [orderId, variantId, totalAmount, totalAmount],
        });
        if (withHold) {
            const itemId = (await one<{ id: string }>("SELECT id FROM order_items WHERE order_id = ?", [orderId])).id;
            await db.query(`INSERT INTO inventory_reservations (store_id, inventory_id, order_item_id, quantity,
                status, expires_at, idempotency_key, created_at, updated_at)
                VALUES (${HAPPYSHOP}, ?, ?, 1, 'active', statement_timestamp() + INTERVAL '15 MINUTE',
                    ?, statement_timestamp(), statement_timestamp())`, {
                replacements: [inventoryId, itemId, `vnp-hold:${orderId}`],
            });
        }
        return orderId;
    };

    beforeAll(async () => {
        if (!env.V2_MIGRATIONS_TARGET_DATABASE?.endsWith("_test")) throw new Error("Explicit _test database required.");
        await runV2Migrations("up");
        db = new Sequelize(env.V2_MIGRATIONS_TARGET_DATABASE, env.DATABASE_USER, env.DATABASE_PASSWORD, {
            host: env.DATABASE_HOST, port: env.DATABASE_PORT, dialect: "postgres", logging: false,
        });
        await db.authenticate();
        const email = `vnpay-attempt-${suffix}@example.test`;
        await db.query("INSERT INTO accounts (email, status, created_at, updated_at) VALUES (?, 'active', statement_timestamp(), statement_timestamp())",
            { replacements: [email] });
        const accountId = (await one<{ id: string }>("SELECT id FROM accounts WHERE email = ?", [email])).id;
        await db.query(`INSERT INTO customers (store_id, account_id, full_name, status, loyalty_points, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, 'VNPay buyer', 'active', 0, statement_timestamp(), statement_timestamp())`,
            { replacements: [accountId] });
        const customerId = (await one<{ id: string }>("SELECT id FROM customers WHERE account_id = ?", [accountId])).id;
        buyer = { accountId, storeId: "1", customerId, employeeId: null, grants: [] };
        await db.query(`INSERT INTO branches (store_id, code, name, address, type, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, 'VNPay branch', 'Test', 'branch', statement_timestamp(), statement_timestamp())`,
            { replacements: [`VNP-${suffix.toUpperCase()}`] });
        branchId = (await one<{ id: string }>("SELECT id FROM branches WHERE code = ?", [`VNP-${suffix.toUpperCase()}`])).id;
        await db.query(`INSERT INTO categories (store_id, catalog_profile_id, code, name, slug, created_at, updated_at) VALUES (${HAPPYSHOP}, ${HAPPYSHOP_PROFILE}, ?, 'VNPay category', ?, statement_timestamp(), statement_timestamp())`,
            { replacements: [`VNP-${suffix.toUpperCase()}`, `vnp-${suffix}`] });
        const categoryId = (await one<{ id: string }>("SELECT id FROM categories WHERE code = ?", [`VNP-${suffix.toUpperCase()}`])).id;
        await db.query(`INSERT INTO products (store_id, category_id, name, slug, base_price, status, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, 'VNPay product', ?, '100.0000', 'active', statement_timestamp(), statement_timestamp())`,
            { replacements: [categoryId, `vnp-product-${suffix}`] });
        const productId = (await one<{ id: string }>("SELECT id FROM products WHERE slug = ?", [`vnp-product-${suffix}`])).id;
        await db.query("INSERT INTO sizes (name, created_at, updated_at) VALUES (?, statement_timestamp(), statement_timestamp())",
            { replacements: [`VNP-${suffix.toUpperCase()}`] });
        const sizeId = (await one<{ id: string }>("SELECT id FROM sizes WHERE name = ?", [`VNP-${suffix.toUpperCase()}`])).id;
        await db.query(`INSERT INTO product_variants (store_id, product_id, option_key, sku, status, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, ?, ?, 'active', statement_timestamp(), statement_timestamp())`,
            { replacements: [productId, sizeId, `VNP-${suffix.toUpperCase()}`] });
        variantId = (await one<{ id: string }>("SELECT id FROM product_variants WHERE sku = ?", [`VNP-${suffix.toUpperCase()}`])).id;
        await db.query(`INSERT INTO inventories (store_id, branch_id, product_variant_id, stock, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, ?, 100, statement_timestamp(), statement_timestamp())`,
            { replacements: [branchId, variantId] });
        inventoryId = (await one<{ id: string }>("SELECT id FROM inventories WHERE branch_id = ? AND product_variant_id = ?", [branchId, variantId])).id;
        await db.query("INSERT INTO payment_methods (code, name, is_active, created_at, updated_at) VALUES ('VNPAY', 'VNPAY', TRUE, statement_timestamp(), statement_timestamp()) ON CONFLICT (code) DO UPDATE SET is_active = TRUE");
        methodId = (await one<{ id: string }>("SELECT id FROM payment_methods WHERE code = 'VNPAY'")).id;
        service = new VnPayAttemptV2Service({ repository:
            new SequelizeVnPayAttemptV2Repository(createSalesV2Persistence(db)) });
        callbacks = new VnPayPaymentCallbackV2Service({
            gateway: { verifyCallback: () => nextCallback },
            repository: new SequelizeVnPayPaymentCallbackV2Repository(createSalesV2Persistence(db)),
        });
    });
    afterAll(async () => { await db?.close(); });

    it("reserves the remaining amount once and replays the same key", async () => {
        const orderId = await createOrder(`VNP-A-${suffix.toUpperCase()}`);
        const first = await service.reserve(buyer, { orderId, requestKey: `pay-a-${suffix}` });
        expect(first).toMatchObject({ kind: "created", amount: "100.0000", status: "pending" });
        if (first.kind !== "created") throw new Error("Payment reservation fixture failed.");
        expect(await service.reserve(buyer, { orderId, requestKey: `PAY-A-${suffix.toUpperCase()}` }))
            .toEqual({ ...first, kind: "replayed" });
        const stored = await one<{ amount: string; status: string; merchantReference: string }>(
            "SELECT amount, status, merchant_reference AS \"merchantReference\" FROM payments WHERE id = ?", [first.paymentId]);
        expect(stored).toEqual({ amount: "100.0000", status: "pending", merchantReference: first.merchantReference });
        expect(Number((await one<{ n: string }>("SELECT COUNT(*) AS n FROM payments WHERE order_id = ?", [orderId])).n)).toBe(1);
    });

    it("replays an existing attempt after VNPay is disabled but refuses a new one", async () => {
        const orderId = await createOrder(`VNP-DISABLED-${suffix.toUpperCase()}`);
        const input = { orderId, requestKey: `pay-disabled-${suffix}` };
        const first = await service.reserve(buyer, input);
        expect(first.kind).toBe("created");
        await db.query("UPDATE payment_methods SET is_active = FALSE WHERE id = ?", { replacements: [methodId] });
        try {
            expect(await service.reserve(buyer, input)).toEqual({ ...first, kind: "replayed" });
            expect(await service.reserve(buyer, { orderId, requestKey: `pay-new-disabled-${suffix}` }))
                .toEqual({ kind: "payment_unavailable" });
        } finally {
            await db.query("UPDATE payment_methods SET is_active = TRUE WHERE id = ?", { replacements: [methodId] });
        }
    });

    it("does not create a new attempt while a concurrent admin disables VNPay", async () => {
        const orderId = await createOrder(`VNP-DISABLE-RACE-${suffix.toUpperCase()}`);
        const adminTransaction = await db.transaction();
        let committed = false;
        try {
            await db.query("UPDATE payment_methods SET is_active = FALSE WHERE id = ?", {
                replacements: [methodId], transaction: adminTransaction,
            });
            const attempt = service.reserve(buyer, { orderId, requestKey: `pay-disable-race-${suffix}` });
            await new Promise((resolve) => setTimeout(resolve, 100));
            await adminTransaction.commit();
            committed = true;
            expect(await attempt).toEqual({ kind: "payment_unavailable" });
            expect(Number((await one<{ n: string }>("SELECT COUNT(*) AS n FROM payments WHERE order_id = ?",
                [orderId])).n)).toBe(0);
        } finally {
            if (!committed) await adminTransaction.rollback();
            await db.query("UPDATE payment_methods SET is_active = TRUE WHERE id = ?", { replacements: [methodId] });
        }
    });

    it("lets only one concurrent request reserve the remaining amount", async () => {
        const orderId = await createOrder(`VNP-RACE-${suffix.toUpperCase()}`);
        const results = await Promise.all(["left", "right"].map((side) => service.reserve(buyer, {
            orderId, requestKey: `pay-${side}-${suffix}`,
        })));
        expect(results.map((result) => result.kind).sort()).toEqual(["created", "payment_in_progress"]);
        expect(Number((await one<{ n: string }>("SELECT COUNT(*) AS n FROM payments WHERE order_id = ?", [orderId])).n)).toBe(1);
    });

    it("uses completed payment to calculate only the remaining VND and rejects foreign orders", async () => {
        const orderId = await createOrder(`VNP-PART-${suffix.toUpperCase()}`);
        await db.query(`INSERT INTO payments (store_id, order_id, payment_method_id, provider, merchant_reference,
            amount, status, paid_at, created_at, updated_at)
            VALUES (${HAPPYSHOP}, ?, ?, 'vnpay', ?, '40.0000', 'completed', statement_timestamp(), statement_timestamp(), statement_timestamp())`, {
            replacements: [orderId, methodId, `vnpay:prior:${suffix}`],
        });
        expect(await service.reserve({ ...buyer, customerId: "9223372036854775807" }, {
            orderId, requestKey: `pay-foreign-${suffix}`,
        })).toEqual({ kind: "forbidden" });
        expect(await service.reserve(buyer, { orderId, requestKey: `pay-part-${suffix}` }))
            .toMatchObject({ kind: "created", amount: "60.0000" });
    });

    it("refuses to start payment for an order with missing or expired stock holds", async () => {
        const missingOrderId = await createOrder(`VNP-MISSING-${suffix.toUpperCase()}`, "100.0000", false);
        expect(await service.reserve(buyer, { orderId: missingOrderId, requestKey: `pay-missing-${suffix}` }))
            .toEqual({ kind: "order_not_payable" });
        const expiredOrderId = await createOrder(`VNP-EXPIRED-${suffix.toUpperCase()}`);
        await db.query(`UPDATE inventory_reservations SET expires_at = statement_timestamp() - INTERVAL '1 SECOND'
            WHERE order_item_id IN (SELECT id FROM order_items WHERE order_id = ?)`, {
            replacements: [expiredOrderId],
        });
        expect(await service.reserve(buyer, { orderId: expiredOrderId, requestKey: `pay-expired-${suffix}` }))
            .toEqual({ kind: "order_not_payable" });
        expect(Number((await one<{ n: string }>("SELECT COUNT(*) AS n FROM payments WHERE order_id IN (?, ?)",
            [missingOrderId, expiredOrderId])).n)).toBe(0);
    });

    it("records one verified VNPay success atomically and replays its provider event", async () => {
        const orderId = await createOrder(`VNP-CALLBACK-${suffix.toUpperCase()}`);
        const attempt = await service.reserve(buyer, { orderId, requestKey: `callback-${suffix}` });
        if (attempt.kind !== "created") throw new Error("VNPay callback fixture was not reserved.");
        nextCallback = {
            kind: "verified", paymentId: attempt.paymentId, transactionReference: `V2${attempt.paymentId}`,
            amount: attempt.amount, providerTransactionId: `700${suffix.slice(0, 9)}`,
            outcome: "completed", responseCode: "00", transactionStatus: "00",
            eventKey: `vnpay:V2${attempt.paymentId}:700${suffix.slice(0, 9)}`,
        };

        expect(await callbacks.handle({ vnp_SecureHash: "test-only" })).toEqual({
            kind: "processed", paymentId: attempt.paymentId, status: "completed",
        });
        expect(await callbacks.handle({ vnp_SecureHash: "test-only" })).toEqual({
            kind: "replayed", paymentId: attempt.paymentId, status: "completed",
        });
        const stored = await one<{ status: string; amount: string; transactionId: string; paidAt: Date | null }>(
            "SELECT status, amount, provider_transaction_id AS \"transactionId\", paid_at AS \"paidAt\" FROM payments WHERE id = ?",
            [attempt.paymentId],
        );
        expect(stored).toMatchObject({ status: "completed", amount: "100.0000", transactionId: `700${suffix.slice(0, 9)}` });
        expect(stored.paidAt).not.toBeNull();
        expect(Number((await one<{ n: string }>(
            "SELECT COUNT(*) AS n FROM payment_events WHERE payment_id = ?", [attempt.paymentId],
        )).n)).toBe(1);
    });

    it("fails closed on amount mismatch and never downgrades a completed payment", async () => {
        const orderId = await createOrder(`VNP-CALLBACK-GUARD-${suffix.toUpperCase()}`);
        const attempt = await service.reserve(buyer, { orderId, requestKey: `callback-guard-${suffix}` });
        if (attempt.kind !== "created") throw new Error("VNPay callback guard fixture was not reserved.");
        nextCallback = {
            kind: "verified", paymentId: attempt.paymentId, transactionReference: `V2${attempt.paymentId}`,
            amount: serializeMoney("99.0000"), providerTransactionId: `701${suffix.slice(0, 9)}`,
            outcome: "completed", responseCode: "00", transactionStatus: "00",
            eventKey: `vnpay:V2${attempt.paymentId}:701${suffix.slice(0, 9)}`,
        };
        expect(await callbacks.handle({ vnp_SecureHash: "test-only" })).toEqual({
            kind: "amount_mismatch", paymentId: attempt.paymentId,
        });
        expect((await one<{ status: string }>("SELECT status FROM payments WHERE id = ?", [attempt.paymentId])).status)
            .toBe("pending");

        nextCallback = { ...nextCallback, amount: attempt.amount, providerTransactionId: `702${suffix.slice(0, 9)}`,
            eventKey: `vnpay:V2${attempt.paymentId}:702${suffix.slice(0, 9)}` };
        expect(await callbacks.handle({ vnp_SecureHash: "test-only" })).toMatchObject({ kind: "processed", status: "completed" });
        nextCallback = { ...nextCallback, outcome: "failed", responseCode: "24", transactionStatus: "02",
            providerTransactionId: null, eventKey: `vnpay:V2${attempt.paymentId}:late-failure` };
        expect(await callbacks.handle({ vnp_SecureHash: "test-only" })).toEqual({
            kind: "completed_conflict", paymentId: attempt.paymentId,
        });
        expect((await one<{ status: string }>("SELECT status FROM payments WHERE id = ?", [attempt.paymentId])).status)
            .toBe("completed");
    });

    it("does not allow a later callback to replace a known VNPay transaction number", async () => {
        const orderId = await createOrder(`VNP-CALLBACK-TXN-${suffix.toUpperCase()}`);
        const attempt = await service.reserve(buyer, { orderId, requestKey: `callback-transaction-${suffix}` });
        if (attempt.kind !== "created") throw new Error("VNPay callback transaction fixture was not reserved.");
        nextCallback = {
            kind: "verified", paymentId: attempt.paymentId, transactionReference: `V2${attempt.paymentId}`,
            amount: attempt.amount, providerTransactionId: `703${suffix.slice(0, 9)}`,
            outcome: "failed", responseCode: "24", transactionStatus: "02",
            eventKey: `vnpay:V2${attempt.paymentId}:703${suffix.slice(0, 9)}`,
        };
        expect(await callbacks.handle({ vnp_SecureHash: "test-only" })).toMatchObject({ kind: "processed", status: "failed" });
        nextCallback = { ...nextCallback, providerTransactionId: `704${suffix.slice(0, 9)}`,
            outcome: "completed", responseCode: "00", transactionStatus: "00",
            eventKey: `vnpay:V2${attempt.paymentId}:704${suffix.slice(0, 9)}` };
        expect(await callbacks.handle({ vnp_SecureHash: "test-only" })).toEqual({
            kind: "provider_transaction_conflict", paymentId: attempt.paymentId,
        });
        expect((await one<{ status: string }>("SELECT status FROM payments WHERE id = ?", [attempt.paymentId])).status)
            .toBe("failed");
    });

    it("processes concurrent copies of one verified provider event exactly once", async () => {
        const orderId = await createOrder(`VNP-CALLBACK-RACE-${suffix.toUpperCase()}`);
        const attempt = await service.reserve(buyer, { orderId, requestKey: `callback-race-${suffix}` });
        if (attempt.kind !== "created") throw new Error("VNPay callback race fixture was not reserved.");
        nextCallback = {
            kind: "verified", paymentId: attempt.paymentId, transactionReference: `V2${attempt.paymentId}`,
            amount: attempt.amount, providerTransactionId: `705${suffix.slice(0, 9)}`,
            outcome: "completed", responseCode: "00", transactionStatus: "00",
            eventKey: `vnpay:V2${attempt.paymentId}:705${suffix.slice(0, 9)}`,
        };
        const results = await Promise.all([
            callbacks.handle({ vnp_SecureHash: "test-only" }),
            callbacks.handle({ vnp_SecureHash: "test-only" }),
        ]);
        expect(results.map((result) => result.kind).sort()).toEqual(["processed", "replayed"]);
        expect(Number((await one<{ n: string }>(
            "SELECT COUNT(*) AS n FROM payment_events WHERE payment_id = ?", [attempt.paymentId],
        )).n)).toBe(1);
    });
});
