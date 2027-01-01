import { createHmac, randomUUID } from "node:crypto";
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
import { VnPayGatewayV2 } from "../../src/infrastructure/payment/vnpay-gateway-v2.js";
import { SequelizeOrderExpiryRepository } from "../../src/modules/commerce/persistence/order-expiry.repository.js";
import type { V2AccessContext } from "../../src/modules/identity-access/application/access-context.js";
import { PaymentReconciler } from "../../src/modules/payment/application/payment-reconciler.js";
import { SequelizeVnPayPaymentCallbackV2Repository } from "../../src/modules/payment/persistence/vnpay-payment-callback-v2.repository.js";
import { createApiV2Router } from "../../src/routes/api-v2.js";
import { signV2AccessToken } from "../../src/security/v2-access-token.js";
import { serializeEntityId, serializeMoney } from "../../src/shared/contracts/database-scalars.js";
import { createTestCheckout, type TestOrder } from "./support/checkout.js";
import { isolatedShopDb } from "./support/isolatedShopDb.js";
import { createTestLifecycle } from "./support/lifecycle.js";
import { hireTestStaff, joinTestShop, need, openTestBuyer, openTestShop, publishTestShop, stockTestShop, type StockedShop } from "./support/testShop.js";

const enabled = process.env.RUN_DATABASE_V2_TESTS === "true";
const hashSecret = randomUUID();
const web = (persistence: V2Persistence) => createApp({ apiRouter: createApiV2Router({
    persistence, mediaProvider: { upload: vi.fn(), delete: vi.fn() },
    paymentGateway: new VnPayGatewayV2({ tmnCode: "TEST0039", hashSecret,
        paymentUrl: "https://example.test/pay", returnUrl: "http://localhost:8080/api/v1/payment-return" }),
}) });
const bearer = (accountId: string) => "Bearer " + signV2AccessToken({ version: 2, accountId, customerId: null, employeeId: null,
    roleGrants: [{ roleCode: "CUSTOMER", scope: { type: "global" } }] });
const ipn = async (app: ReturnType<typeof web>, id: string) => {
    const fields = { vnp_Amount: "15000000", vnp_ResponseCode: "00", vnp_TmnCode: "TEST0039",
        vnp_TransactionNo: id, vnp_TransactionStatus: "00", vnp_TxnRef: "V2" + id };
    const signature = createHmac("sha512", hashSecret).update(new URLSearchParams(fields).toString()).digest("hex");
    return (await request(app).get("/api/v1/vnpay/ipn").query({ ...fields, vnp_SecureHash: signature }).expect(200)).body.RspCode;
};
// Claim only this fixture. Never take a payment left by a different suite.
const reconcile = (persistence: V2Persistence, storeId: string, id: string) => {
    const amount = serializeMoney("150000.0000");
    return new PaymentReconciler({
        callbacks: new SequelizeVnPayPaymentCallbackV2Repository(persistence),
        payments: { claimNext: async () => ({ storeId, id: serializeEntityId(id), amount, createdAt: new Date(), configId: null }) },
        ask: async () => ({ kind: "found", transactionStatus: "00", transactionId: id, amount }),
    }).runOnce();
};
const attempt = async ({ sequelize }: V2Persistence, storeId: string, orderId: string, method = "VNPAY") =>
    (await sequelize.query<{ id: string }>(`INSERT INTO payments
        (store_id, order_id, payment_method_id, provider, merchant_reference, amount, status, created_at, updated_at)
        SELECT ?, ?, id, 'vnpay', ?, 150000, 'pending', now(), now() FROM payment_methods WHERE code = ? RETURNING id`,
    { type: QueryTypes.SELECT, replacements: [storeId, orderId, "vnpay:" + randomUUID(), method] }))[0]!.id;

describe.skipIf(!enabled)("Order notifications on PostgreSQL", () => {
    let fx: Awaited<ReturnType<typeof isolatedShopDb>>, owner: V2AccessContext, buyer: V2AccessContext, shop: StockedShop;
    let storeId: string, admin: string;
    const rows = <T extends object>(sql: string, ...replacements: string[]) => fx.db.query<T>(sql, { replacements, type: QueryTypes.SELECT });
    const run = (sql: string, ...replacements: string[]) => fx.db.query(sql, { replacements });
    const notices = () => rows<{ recipient: string; type: string; title: string; content: string; data: { orderId: string } }>(
        'SELECT recipient_account_id AS recipient, type, title, content, data FROM notifications WHERE store_id = ? ORDER BY id', storeId);
    const place = async (input: Partial<TestOrder> = {}, who = buyer, stock = shop) => need(await createTestCheckout(fx.persistence).order(who, {
        branchId: stock.outlet, items: [{ variantId: stock.variant, quantity: 1 }], recipientName: "Lan", recipientPhone: "0900000000",
        voucherCode: null, checkoutKey: randomUUID(), paymentMode: "cash_pickup", ...input,
    }), "orderId");
    const staff = async (branchId = shop.outlet, roleCode = "SALES_STAFF") => {
        const account = await openTestBuyer(fx.persistence);
        await hireTestStaff(fx.persistence, account, { storeId, branchId, roleCode });
        return account;
    };

    beforeAll(async () => { await runV2Migrations("up"); }, 60_000);
    beforeEach(async () => {
        fx = await isolatedShopDb();
        const email = randomUUID() + "@example.test";
        await seedV2Database(fx.db, { email, password: randomUUID() });
        admin = (await rows<{ id: string }>("SELECT id FROM accounts WHERE email = ?", email))[0]!.id;
        owner = await openTestShop(fx.persistence);
        storeId = owner.storeId;
        shop = await stockTestShop(fx.persistence, owner, { price: "150000", suffix: "NOTIFY" });
        buyer = await joinTestShop(fx.persistence, await openTestBuyer(fx.persistence), storeId);
    }, 30_000);
    afterEach(async () => { await fx?.rollback(); });

    it("notifies the owner and distinct active readers of this outlet once, including store grants", async () => {
        const other = (await rows<{ id: string }>(`INSERT INTO branches (store_id, code, name, address, created_at, updated_at)
            VALUES (?, 'OTHER', 'Other', 'Test', now(), now()) RETURNING id`, storeId))[0]!.id;
        const seller = await staff(), manager = await staff(other);
        await staff(other);
        await staff(shop.outlet, "INVENTORY_STAFF");
        await run("UPDATE accounts SET status = 'locked' WHERE id = ?", await staff());
        await run("UPDATE employees SET status = 'inactive' WHERE store_id = ? AND account_id = ?", storeId, await staff());
        await run("DELETE FROM account_roles WHERE store_id = ? AND account_id = ?", storeId, await staff());
        await run(`INSERT INTO account_roles (store_id, account_id, role_id, scope_type, scope_key, branch_id, assigned_at)
            SELECT ?, ?, id, 'branch', ?, ?, now() FROM roles WHERE code = 'BRANCH_MANAGER'`,
        storeId, seller, "BRANCH:" + shop.outlet, shop.outlet);
        await run(`INSERT INTO account_roles (store_id, account_id, role_id, scope_type, scope_key, assigned_at)
            SELECT ?, ?, id, 'store', ?, now() FROM roles WHERE code = 'SUPER_ADMIN'`, storeId, manager, "STORE:" + storeId);
        const checkoutKey = randomUUID(), orderId = await place({ checkoutKey });
        expect(await place({ checkoutKey })).toBe(orderId);
        const [order] = await rows<{ code: string }>("SELECT code FROM orders WHERE store_id = ? AND id = ?", storeId, orderId);
        const sent = await notices();
        expect(sent.map(n => n.recipient).sort()).toEqual([owner.accountId, seller, manager].sort());
        for (const n of sent) expect(n).toMatchObject({ type: "order_new", title: "Đơn hàng mới",
            content: `Đơn ${order!.code} · Quầy · 150.000 ₫`, data: { orderId } });
        expect(sent[0]!.data).toEqual({ orderId });
    });

    it("also reports a free order that needs no payment confirmation", async () => {
        await run(`INSERT INTO vouchers (store_id, code, discount_type, discount_value, min_order_amount, applies_to_channel, branch_scope,
            starts_at, ends_at, status, created_at, updated_at) VALUES (?, 'FREE', 'fixed', 150000, 0, 'online', 'all',
            now() - INTERVAL '1 day', now() + INTERVAL '1 day', 'active', now(), now())`, storeId);
        const orderId = await place({ voucherCode: "FREE", paymentMode: "none" });
        expect(await notices()).toMatchObject([{ recipient: owner.accountId, type: "order_new", content: expect.stringContaining("· 0 ₫"), data: { orderId } }]);
    });

    it("does not substitute a platform admin for a locked owner", async () => {
        await run("UPDATE accounts SET status = 'locked' WHERE id = ?", owner.accountId);
        await place();
        expect(await notices()).toEqual([]);
    });

    it("falls back to active global admins for ownerless HappyShop", async () => {
        // Only HappyShop may have no owner. Keep all changes inside this test's rollback.
        await run("UPDATE stores SET owner_account_id = ?, slug = ? WHERE slug = 'happyshop'", admin, "old-" + randomUUID().slice(0, 8));
        await run("UPDATE stores SET slug = 'happyshop', owner_account_id = NULL WHERE id = ?", storeId);
        await place();
        expect((await notices()).map(n => n.recipient)).toContain(admin);
    });

    it("rolls back the notice and order if checkout fails before commit", async () => {
        const fail: V2Persistence = { ...fx.persistence, inTransaction: (work) => fx.persistence.inTransaction(async tx => {
            await work(tx);
            expect(await notices()).toHaveLength(1);
            throw new Error("checkout failed");
        }) };
        await expect(createTestCheckout(fail).order(buyer, { checkoutKey: randomUUID(), branchId: shop.outlet,
            items: [{ variantId: shop.variant, quantity: 1 }], recipientName: "Lan", recipientPhone: "0900000000",
            paymentMode: "cash_pickup", voucherCode: null })).rejects.toThrow("checkout failed");
        expect(await notices()).toEqual([]);
        expect(await rows("SELECT id FROM orders WHERE store_id = ?", storeId)).toEqual([]);
    });

    it.each(["IPN", "reconciliation"])("waits for VNPay success via %s and ignores repeated IPNs", async (first) => {
        const orderId = await place({ paymentMode: "vnpay" });
        const id = await attempt(fx.persistence, storeId, orderId), app = web(fx.persistence);
        expect(await notices()).toEqual([]);
        if (first === "IPN") expect(await ipn(app, id)).toBe("00");
        else await reconcile(fx.persistence, storeId, id);
        expect(await notices()).toMatchObject([{ recipient: owner.accountId, type: "order_new", data: { orderId } }]);
        expect(await ipn(app, id)).toBe("02");
        expect(await notices()).toHaveLength(1);
    });

    it("waits for the whole total across partial payments", async () => {
        const orderId = await place({ paymentMode: "vnpay", items: [{ variantId: shop.variant, quantity: 2 }] });
        const app = web(fx.persistence);
        expect(await ipn(app, await attempt(fx.persistence, storeId, orderId))).toBe("00");
        expect(await notices()).toEqual([]);
        await reconcile(fx.persistence, storeId, await attempt(fx.persistence, storeId, orderId));
        expect(await notices()).toMatchObject([{ recipient: owner.accountId, type: "order_new", data: { orderId } }]);
    });

    it("does not announce a cancelled order when money arrives late", async () => {
        const orderId = await place({ paymentMode: "vnpay" });
        expect(await createTestLifecycle(fx.persistence).cancel(owner, orderId, "Dừng đơn")).toBe("cancelled/cancelled");
        const id = await attempt(fx.persistence, storeId, orderId);
        expect(await ipn(web(fx.persistence), id)).toBe("00");
        expect(await notices()).toMatchObject([{ recipient: buyer.accountId, type: "order_updated" }]);
    });

    it("sends the buyer only confirmation, pickup readiness, handover, shop cancellation and expiry, including on retries", async () => {
        const lifecycle = createTestLifecycle(fx.persistence);
        const sold = await place(), cancelled = await place(), expired = await place({ paymentMode: "vnpay" });
        for (let i = 0; i < 2; i++) expect(await lifecycle.confirm(owner, sold)).toBe("confirmed/preparing");
        await run("UPDATE orders SET pickup_due_at = '2027-01-05 11:00:00+00' WHERE store_id = ? AND id = ?", storeId, sold);
        for (let i = 0; i < 2; i++) expect(await lifecycle.ready(owner, sold)).toBe("confirmed/ready_for_pickup");
        for (let i = 0; i < 2; i++) {
            expect(await lifecycle.handover(owner, sold, "150000.0000")).toBe("completed/fulfilled");
            expect(await lifecycle.cancel(owner, cancelled, "Lan 0900000000")).toBe("cancelled/cancelled");
        }
        const [hold] = await rows<{ id: string }>(`UPDATE inventory_reservations r SET expires_at = now() - INTERVAL '1 minute'
            FROM order_items i WHERE r.store_id = ? AND i.store_id = r.store_id AND i.id = r.order_item_id AND i.order_id = ? RETURNING r.id`,
        storeId, expired);
        const expiry = new SequelizeOrderExpiryRepository(fx.persistence);
        for (const kind of ["expired", "skipped"]) expect(await expiry.expireCandidate(owner, serializeEntityId(hold!.id))).toEqual({ kind });
        const updates = (await notices()).filter(n => n.recipient === buyer.accountId);
        expect(updates.map(n => [n.type, n.title, n.data.orderId])).toEqual([
            ["order_updated", "Shop đã xác nhận đơn", sold], ["order_updated", "Đơn đã sẵn sàng, mời bạn đến nhận", sold],
            ["order_updated", "Đã bàn giao đơn", sold],
            ["order_updated", "Shop đã hủy đơn", cancelled], ["order_updated", "Đơn tự hủy do hết hạn giữ hàng", expired],
        ]);
        const [order] = await rows<{ code: string }>("SELECT code FROM orders WHERE store_id = ? AND id = ?", storeId, sold);
        expect(updates[1]!.content).toBe(`Đơn ${order!.code} · Quầy · 150.000 ₫ · Hạn nhận 18:00 05/01/2027`);
        expect(updates.filter(n => n.content.includes("Hạn nhận"))).toHaveLength(1);
        expect(JSON.stringify(updates)).not.toMatch(/Lan|0900000000|@/);
        expect(updates.every(n => n.content.includes("Quầy · 150.000 ₫"))).toBe(true);
    });

    it("uses the Vietnamese calendar day for ready and sends nothing for an exception", async () => {
        const orderId = await place({ paymentMode: "vnpay" });
        await reconcile(fx.persistence, storeId, await attempt(fx.persistence, storeId, orderId));
        const lifecycle = createTestLifecycle(fx.persistence);
        expect(await lifecycle.confirm(owner, orderId)).toBe("confirmed/preparing");
        await run("UPDATE orders SET pickup_due_at = '2027-01-05 17:05:00+00' WHERE store_id = ? AND id = ?", storeId, orderId);
        expect(await lifecycle.ready(owner, orderId)).toBe("confirmed/ready_for_pickup");
        await request(web(fx.persistence)).post(`/api/v1/stores/${storeId}/orders/${orderId}/exception`)
            .set("Authorization", bearer(owner.accountId)).send({ reason: "Hàng bị hỏng" }).expect(200);
        expect((await notices()).filter(n => n.recipient === buyer.accountId)).toMatchObject([
            { title: "Shop đã xác nhận đơn" },
            { title: "Đơn đã sẵn sàng, mời bạn đến nhận", content: expect.stringContaining("Hạn nhận 00:05 06/01/2027") },
        ]);
    });

    it("returns only the buyer's own shop and never resolves a foreign or invalid order reference", async () => {
        const other = await openTestShop(fx.persistence), checkoutKey = randomUUID();
        const second = await joinTestShop(fx.persistence, buyer.accountId, other.storeId);
        const stock = await stockTestShop(fx.persistence, other, { price: "150000", suffix: "NOTIFY" });
        const a = await place({ checkoutKey }), b = await place({ checkoutKey }, second, stock);
        const app = web(fx.persistence), lifecycle = createTestLifecycle(fx.persistence);
        const list = async (path: string, accountId = buyer.accountId) =>
            (await request(app).get("/api/v1/" + path + "/notifications/my").set("Authorization", bearer(accountId)).expect(200)).body.DT;
        for (const [who, id] of [[owner, a], [other, b]] as const) {
            await run("UPDATE orders SET code = 'SAMECODE' WHERE store_id = ? AND id = ?", who.storeId, id);
            await lifecycle.confirm(who, id);
        }
        for (const [id, orderId] of [[storeId, a], [other.storeId, b]] as const) {
            const path = "shops/" + await publishTestShop(fx.persistence, id);
            const result = await list(path);
            expect(result).toMatchObject([{ type: "order_updated", order: { id: orderId, code: "SAMECODE" } }]);
            expect(result[0]).not.toHaveProperty("data");
        }
        for (const orderId of [b, "bad", "9".repeat(40), "+" + a, Number(a)]) await run(`INSERT INTO notifications
            (store_id, recipient_account_id, type, title, content, data, created_at)
            VALUES (?, ?, 'order_new', 'Test', 'Test', ?, now())`, storeId, owner.accountId, JSON.stringify({ orderId }));
        const inbox = await list("stores/" + storeId, owner.accountId);
        expect(inbox).toHaveLength(6);
        expect(inbox.filter((n: { order: unknown }) => n.order !== null)).toMatchObject([{ order: { id: a, code: "SAMECODE" } }]);
    });

    it("splits one account's notices between the shop it runs and the orders it bought", async () => {
        for (const type of ["order_new", "low_stock", "order_updated", "system"]) await run(`INSERT INTO notifications
            (store_id, recipient_account_id, type, title, content, created_at) VALUES (?, ?, ?, 'Test', 'Test', now())`,
        storeId, owner.accountId, type);
        const app = web(fx.persistence);
        const read = (path: string, audience: string, status = 200) => request(app).get(`/api/v1/stores/${storeId}/notifications/${path}${audience}`)
            .set("Authorization", bearer(owner.accountId)).expect(status);
        const types = async (audience: string) => (await read("my", audience)).body.DT.map((n: { type: string }) => n.type).sort();
        expect(await types("?audience=shop")).toEqual(["low_stock", "order_new", "system"]);
        expect(await types("?audience=buyer")).toEqual(["order_updated", "system"]);
        expect(await types("")).toHaveLength(4);
        expect((await read("count", "?audience=shop")).body.DT).toBe(3);
        expect((await read("count", "?audience=buyer")).body.DT).toBe(2);
        expect((await read("count", "")).body.DT).toBe(4);
        await read("my", "?audience=all", 400);
        await read("count", "?audience=all", 400);
    });
});

describe.skipIf(!enabled)("VNPay concurrency on independent PostgreSQL connections", () => {
    it("reports a single order even when two different attempts settle together", async () => {
        await runV2Migrations("up");
        const db = createV2Sequelize(env.V2_MIGRATIONS_TARGET_DATABASE);
        const persistence = createSalesV2Persistence(db), method = randomUUID().toUpperCase();
        try {
            const { storeId, accountId } = await openTestShop(persistence);
            const run = (sql: string, ...replacements: string[]) => db.query(sql, { replacements });
            try {
                await run("INSERT INTO payment_methods (code, name, created_at, updated_at) VALUES (?, 'Test', now(), now())", method);
                await run("INSERT INTO branches (store_id, code, name, address, created_at, updated_at) VALUES (?, 'TEST', 'Quầy', 'Test', now(), now())", storeId);
                await run("INSERT INTO customers (store_id, created_at, updated_at) VALUES (?, now(), now())", storeId);
                const [order] = await db.query<{ id: string }>(`INSERT INTO orders (store_id, code, checkout_key, customer_id, fulfillment_branch_id,
                    channel, fulfillment_type, payment_mode, subtotal_amount, total_amount, placed_at, created_at, updated_at)
                    SELECT b.store_id, 'TEST', 'k', c.id, b.id, 'online', 'store_pickup', 'vnpay', 150000, 150000, now(), now(), now()
                    FROM branches b JOIN customers c ON c.store_id = b.store_id WHERE b.store_id = ? RETURNING id`,
                { type: QueryTypes.SELECT, replacements: [storeId] });
                const a = await attempt(persistence, storeId, order!.id, method), b = await attempt(persistence, storeId, order!.id, method);
                const answers = await Promise.all([ipn(web(persistence), a), reconcile(persistence, storeId, b)]);
                expect(answers).toEqual(["00", true]);
                expect(await db.query("SELECT id FROM payments WHERE store_id = ? AND status = 'completed'",
                    { type: QueryTypes.SELECT, replacements: [storeId] })).toHaveLength(2);
                expect(await db.query("SELECT recipient_account_id, type FROM notifications WHERE store_id = ?",
                    { type: QueryTypes.SELECT, replacements: [storeId] })).toEqual([{ recipient_account_id: accountId, type: "order_new" }]);
            } finally {
                for (const table of ["notifications", "payment_events", "payments", "orders", "customers", "branches", "outbox_events",
                    "store_commands", "storefronts", "storefront_revisions", "categories"])
                    await run(`DELETE FROM ${table} WHERE store_id = ?`, storeId);
                await run("DELETE FROM stores WHERE id = ?", storeId);
                await run("DELETE FROM accounts WHERE id = ?", accountId);
                await run("DELETE FROM payment_methods WHERE code = ?", method);
            }
        } finally { await db.close(); }
    }, 60_000);
});
