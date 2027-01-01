import { createHmac, randomUUID } from "node:crypto";
import type { Express } from "express";
import request from "supertest";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { runV2Migrations } from "../../src/database/v2/migrate.js";
import { seedV2Database } from "../../src/database/v2/seed.js";
import type { Merchant } from "../../src/modules/payment/application/payment-config.service.js";
import { createApiV2Router } from "../../src/routes/api-v2.js";
import { signV2AccessToken } from "../../src/security/v2-access-token.js";
import { buyOverHttp } from "./support/checkout.js";
import { isolatedShopDb } from "./support/isolatedShopDb.js";
import { giveTestMerchant, testBox } from "./support/merchant.js";
import { joinTestShop, openTestBuyer, openTestShop, publishTestShop, stockTestShop } from "./support/testShop.js";

const site = new URL(env.FRONTEND_URL.split(",")[0]!).origin;
const callback = new URL(env.VNP_RETURN_URL);
const bearer = (accountId: string) => "Bearer " + signV2AccessToken({ version: 2, accountId, customerId: null, employeeId: null,
    roleGrants: [{ roleCode: "CUSTOMER", scope: { type: "global" } }] });

// Sign locally as the provider, including an unsolicited destination that must never control Location.
const signed = (merchant: Merchant, reference: string, amount: string) => {
    const fields = { vnp_TmnCode: merchant.tmnCode, vnp_TxnRef: reference, vnp_Amount: amount,
        vnp_ResponseCode: "00", vnp_TransactionStatus: "00", vnp_TransactionNo: "14000001", vnp_ReturnUrl: "//outside.invalid/" };
    const query = new URLSearchParams(fields);
    query.sort();
    return { ...fields, vnp_SecureHash: createHmac("sha512", merchant.hashSecret).update(query.toString()).digest("hex") };
};

describe.skipIf(process.env.RUN_DATABASE_V2_TESTS !== "true")("Shop VNPay browser return on PostgreSQL", () => {
    let fixture: Awaited<ReturnType<typeof isolatedShopDb>>, app: Express;

    beforeAll(async () => { await runV2Migrations("up"); }, 60_000);
    beforeEach(async () => {
        fixture = await isolatedShopDb();
        const { db, persistence } = fixture;
        await seedV2Database(db, { email: `${randomUUID()}@example.test`, password: randomUUID() });
        app = createApp({ apiRouter: createApiV2Router({ persistence, secretBox: testBox,
            mediaProvider: { upload: vi.fn(), delete: vi.fn() } }) });
    });
    afterEach(async () => { await fixture?.rollback(); });

    it("returns to the selling shop without a browser session and guards the subsequent status read", async () => {
        const { persistence } = fixture;
        const a = await openTestShop(persistence), b = await openTestShop(persistence);
        const stock = await stockTestShop(persistence, a, { price: "150000", suffix: randomUUID().slice(0, 8).toUpperCase() });
        const slug = await publishTestShop(persistence, a.storeId), otherSlug = await publishTestShop(persistence, b.storeId);
        const seller = await giveTestMerchant(persistence, a), other = await giveTestMerchant(persistence, b);
        const buyer = await openTestBuyer(persistence);
        for (const shop of [a, b]) await joinTestShop(persistence, buyer, shop.storeId);
        const root = `/api/v1/shops/${slug}`;
        const post = (path: string, body: object) => request(app).post(root + path).set("Authorization", bearer(buyer)).send(body);
        const placed = await buyOverHttp(post, { branchId: stock.outlet, paymentMode: "vnpay", items: [{ variantId: stock.variant, quantity: 1 }] });
        expect(placed.status).toBe(200);
        const orderId = placed.body.data.id;
        const payment = await post("/create-payment-url", { orderId, requestKey: randomUUID() }).expect(200);
        const params = new URL(payment.body.vnpUrl).searchParams;
        expect(params.get("vnp_ReturnUrl")).toBe(callback.href);
        const back = (merchant: Merchant) => request(app).get(callback.pathname)
            .query(signed(merchant, params.get("vnp_TxnRef")!, params.get("vnp_Amount")!));
        const invalid = await back({ ...seller, hashSecret: other.hashSecret }).expect(400);
        expect(invalid.body.error.code).toBe("INVALID_PAYMENT_RETURN");
        expect(invalid.headers.location).toBeUndefined();
        await back(seller).expect(303).expect("Location", `${site}/s/${slug}/payment-status?orderId=${orderId}`);

        const status = `/order/${orderId}/payment-status`;
        const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() - 3_600_000);
        let expired: string;
        try { expired = bearer(buyer); } finally { clock.mockRestore(); }
        await request(app).get(root + status).set("Authorization", expired).expect(401);
        await request(app).get(`/api/v1/shops/${otherSlug}${status}`).set("Authorization", bearer(buyer)).expect(404);
        const current = await request(app).get(root + status).set("Authorization", bearer(buyer)).expect(200);
        expect(current.body.DT).toMatchObject({ orderId, paymentStatus: "pending" });
    });

    it("uses only the configured status page without an order ID for a signed unknown reference", async () => {
        const { persistence } = fixture;
        const merchant = await giveTestMerchant(persistence, await openTestShop(persistence));
        await request(app).get(callback.pathname).query(signed(merchant, "V29000000000000000000", "15000000"))
            .expect(303).expect("Location", `${site}/payment-status`);
    });
});
