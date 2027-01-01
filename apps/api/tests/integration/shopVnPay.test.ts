import { createHmac, randomUUID } from "node:crypto";
import type express from "express";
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
import { VnPayGatewayV2 } from "../../src/infrastructure/payment/vnpay-gateway-v2.js";
import type { CatalogMediaProvider } from "../../src/modules/catalog/application/catalog-media-provider.js";
import type { V2AccessContext } from "../../src/modules/identity-access/application/access-context.js";
import type { MerchantVerdict } from "../../src/modules/payment/application/payment-config.service.js";
import { createApiV2Router } from "../../src/routes/api-v2.js";
import { signV2AccessToken } from "../../src/security/v2-access-token.js";
import { buyOverHttp } from "./support/checkout.js";
import { testBox } from "./support/merchant.js";
import { hireTestStaff, joinTestShop, openTestBuyer, openTestShop, publishTestShop, stockTestShop, type StockedShop } from "./support/testShop.js";

type Merchant = { tmnCode: string; hashSecret: string };
type Shop = StockedShop & { owner: V2AccessContext; id: string; slug: string };
const platform: Merchant = { tmnCode: "HAPPY001", hashSecret: "the-secret-of-the-platform" };
const urls = { paymentUrl: "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html", returnUrl: "http://localhost:8080/api/v1/payment-return" };
const merchant = (letter: string): Merchant => ({ tmnCode: letter + randomUUID().slice(0, 7).toUpperCase(), hashSecret: `the-secret-of-shop-${letter}-${randomUUID()}` });
const bearer = (accountId: string, customerId: string | null = null) => `Bearer ${signV2AccessToken({ version: 2, accountId, customerId, employeeId: null,
    roleGrants: [{ roleCode: "CUSTOMER", scope: { type: "global" } }] } as never)}`;

/** The way VNPay signs what it tells a merchant. */
const signed = ({ tmnCode, hashSecret }: Merchant, fields: Record<string, string>) => {
    const all: Record<string, string> = { vnp_TmnCode: tmnCode, vnp_ResponseCode: "00", vnp_TransactionStatus: "00", vnp_TransactionNo: "14000001", ...fields };
    const text = new URLSearchParams(Object.entries(all).sort(([a], [b]) => a < b ? -1 : 1)).toString();
    return { ...all, vnp_SecureHash: createHmac("sha512", hashSecret).update(text, "utf8").digest("hex") };
};

describe.skipIf(process.env.RUN_DATABASE_V2_TESTS !== "true")("VNPay of every shop on PostgreSQL", () => {
    let db: Sequelize, persistence: V2Persistence, app: express.Express, bare: express.Express;
    let a: Shop, b: Shop, buyer: string;
    const verdict = vi.fn<(merchant: Merchant) => Promise<MerchantVerdict>>();

    const rows = <T extends object>(sql: string, replacements: unknown[] = []) => db.query<T>(sql, { type: QueryTypes.SELECT, replacements });
    const config = (shop: Pick<Shop, "id">, method: "get" | "put" | "delete", body?: object, who?: string, to = app) =>
        request(to)[method](`/api/v1/stores/${shop.id}/payment-config/vnpay`).set("Authorization", who ?? bearer((shop as Shop).owner.accountId)).send(body);
    const attach = async (shop: Shop, letter: string) => {
        const mine = merchant(letter);
        await config(shop, "put", mine).expect(200);
        return mine;
    };
    const at = (shop: Shop, path: string) => `/api/v1/shops/${shop.slug}${path}`;
    const post = (shop: Shop) => (path: string, body: object) => request(app).post(at(shop, path)).set("Authorization", bearer(buyer)).send(body);
    const order = async (shop: Shop) => {
        const placed = await buyOverHttp(post(shop), { branchId: shop.outlet, items: [{ variantId: shop.variant, quantity: 1 }], paymentMode: "vnpay" });
        expect(placed.body).toMatchObject({ data: { paymentMode: "vnpay" } });
        return placed.body.data.id as string;
    };
    /** Opens the payment page of an order and reads the address the customer is sent to. */
    const pay = async (shop: Shop, orderId: string, requestKey: string = randomUUID()) => {
        const { body } = await post(shop)("/create-payment-url", { orderId, requestKey }).expect(200);
        const query = Object.fromEntries(new URL(body.vnpUrl).searchParams);
        return { query, reference: query.vnp_TxnRef!, amount: query.vnp_Amount! };
    };
    const ipn = async (by: Merchant, { reference, amount }: { reference: string; amount: string }, more: Record<string, string> = {}) =>
        (await request(app).get("/api/v1/vnpay/ipn").query(signed(by, { vnp_TxnRef: reference, vnp_Amount: amount, ...more })).expect(200)).body.RspCode as string;
    const paid = async (shop: Shop, orderId: string) => (await rows<{ status: string }>("SELECT status FROM payments WHERE store_id = ? AND order_id = ? ORDER BY id", [shop.id, orderId])).map(({ status }) => status);
    const modes = async (shop: Shop) => (await post(shop)("/checkout/quotes",
        { branchId: null, items: [{ variantId: shop.variant, quantity: 1 }], voucherCode: null }).expect(200)).body.data.paymentModes;

    beforeAll(async () => {
        const target = env.V2_MIGRATIONS_TARGET_DATABASE;
        if (!target?.endsWith("_test")) throw new Error("Requires an isolated test database.");
        await runV2Migrations("up");
        db = createV2Sequelize(target);
        persistence = createSalesV2Persistence(db);
        await seedV2Database(db, { email: `vnpay-${randomUUID()}@example.test`, password: "vnpay-admin-password-123" });
        const mediaProvider = {} as CatalogMediaProvider;
        const paymentGateway = new VnPayGatewayV2({ ...platform, ...urls });
        app = createApp({ apiRouter: createApiV2Router({ persistence, mediaProvider, paymentGateway, secretBox: testBox, checkMerchant: verdict }) });
        bare = createApp({ apiRouter: createApiV2Router({ persistence, mediaProvider, secretBox: null, checkMerchant: verdict }) });
    }, 60_000);
    beforeEach(async () => {
        verdict.mockReset().mockResolvedValue("accepted");
        const open = async (): Promise<Shop> => {
            const owner = await openTestShop(persistence);
            const stocked = await stockTestShop(persistence, owner, { price: "150000", suffix: randomUUID().slice(0, 8).toUpperCase() });
            return { ...stocked, owner, id: owner.storeId, slug: await publishTestShop(persistence, owner.storeId) };
        };
        [a, b] = [await open(), await open()];
        buyer = await openTestBuyer(persistence);
        for (const { id } of [a, b]) await joinTestShop(persistence, buyer, id);
    });
    afterAll(async () => db?.close());

    it("never lets the merchant of the platform take money for another shop", async () => {
        expect(await modes(a)).toEqual(["cash_pickup"]);
        expect((await request(app).get(at(a, "/payment-capabilities")).expect(200)).body.DT).toEqual({ vnPayEnabled: false });
        // Happyshop has no address with a shop in it, and keeps the merchant from the environment.
        expect((await request(app).get("/api/v1/payment-capabilities").expect(200)).body.DT).toEqual({ vnPayEnabled: true });
        const refused = await buyOverHttp(post(a), { branchId: a.outlet, items: [{ variantId: a.variant, quantity: 1 }], paymentMode: "vnpay" });
        expect([refused.status, refused.body.error.code]).toEqual([409, "PAYMENT_MODE_UNAVAILABLE"]);
        await attach(b, "B");
        expect(await modes(a)).toEqual(["cash_pickup"]);
        expect(await modes(b)).toEqual(["cash_pickup", "vnpay"]);
    });

    it("O5: signs for each shop with its own merchant and believes nobody else", async () => {
        const [ofA, ofB] = [await attach(a, "A"), await attach(b, "B")];
        const [orderA, orderB] = [await order(a), await order(b)];
        const [payA, payB] = [await pay(a, orderA), await pay(b, orderB)];
        expect([payA.query.vnp_TmnCode, payB.query.vnp_TmnCode]).toEqual([ofA.tmnCode, ofB.tmnCode]);

        for (const [liar, code] of [[ofB, "97"], [platform, "97"], [{ ...ofA, hashSecret: ofB.hashSecret }, "97"], [{ ...ofA, tmnCode: ofB.tmnCode }, "97"]] as const)
            expect(await ipn(liar, payA)).toBe(code);
        expect(await paid(a, orderA)).toEqual(["pending"]);

        // The same transaction number may exist at two merchants.
        expect([await ipn(ofA, payA), await ipn(ofB, payB)]).toEqual(["00", "00"]);
        expect(await ipn(ofA, payA)).toBe("02");
        expect([await paid(a, orderA), await paid(b, orderB)]).toEqual([["completed"], ["completed"]]);
        expect(await rows("SELECT store_id AS id FROM payment_events WHERE store_id IN (?, ?) ORDER BY store_id", [a.id, b.id])).toEqual([{ id: a.id }, { id: b.id }]);
    });

    it("sends the browser back to the shop only for a return its own merchant signed", async () => {
        const [ofA, ofB] = [await attach(a, "A"), await attach(b, "B")];
        const orderId = await order(a);
        const { reference, amount } = await pay(a, orderId);
        const back = (by: Merchant) => request(app).get("/api/v1/payment-return").query(signed(by, { vnp_TxnRef: reference, vnp_Amount: amount }));
        await back(ofB).expect(400);
        const home = new URL((await back(ofA).expect(303)).headers.location!);
        expect([home.pathname, home.searchParams.get("orderId")]).toEqual([`/s/${a.slug}/payment-status`, orderId]);
        expect(await paid(a, orderId)).toEqual(["pending"]);
    });

    it("answers VNPay that a signed payment does not exist, and tells a stranger nothing", async () => {
        const ofA = await attach(a, "A");
        const nowhere = { reference: "V29000000000000000000", amount: "15000000" };
        expect(await ipn(ofA, nowhere)).toBe("01");
        expect(await ipn({ ...ofA, hashSecret: "guess" }, nowhere)).toBe("97");
        expect(await ipn({ tmnCode: "UNKNOWN1", hashSecret: "guess" }, nowhere)).toBe("97");
    });

    it("keeps recording payments that were signed before the merchant changed or stopped", async () => {
        const first = await attach(a, "A");
        const [waiting, stopped] = [await order(a), await order(a)];
        const [old, last] = [await pay(a, waiting), await pay(a, stopped)];
        const second = await attach(a, "C");
        expect(await ipn(second, old)).toBe("97");
        expect(await ipn(first, old)).toBe("00");
        // The link that is still open keeps the merchant it was made with.
        const key = randomUUID(), later = await order(a);
        expect((await pay(a, later, key)).query.vnp_TmnCode).toBe(second.tmnCode);
        await config(a, "delete").expect(200);
        expect((await pay(a, later, key)).query.vnp_TmnCode).toBe(second.tmnCode);
        expect(await modes(a)).toEqual(["cash_pickup"]);
        expect(await ipn(first, last, { vnp_TransactionNo: "14000002" })).toBe("00");
        expect([await paid(a, waiting), await paid(a, stopped)]).toEqual([["completed"], ["completed"]]);
        expect((await rows<{ n: string }>("SELECT count(*) AS n FROM store_payment_configs WHERE store_id = ?", [a.id]))[0]!.n).toBe("2");
    });

    it("opens no new payment after the shop stopped, even for an order that chose VNPay", async () => {
        await attach(a, "A");
        const orderId = await order(a);
        await config(a, "delete").expect(200);
        await post(a)("/create-payment-url", { orderId, requestKey: randomUUID() }).expect(503);
        expect(await paid(a, orderId)).toEqual([]);
    });

    it("turns on only a merchant VNPay has just accepted, and never shows the secret again", async () => {
        expect((await config(a, "get").expect(200)).body.data).toEqual({ available: true, source: null, tmnCode: null, verifiedAt: null, ipnUrl: "http://localhost:8080/api/v1/vnpay/ipn" });
        const mine = merchant("A");
        const saved = await config(a, "put", mine).expect(200);
        expect(verdict).toHaveBeenCalledWith(mine);
        expect(saved.body.data).toMatchObject({ available: true, source: "shop", tmnCode: mine.tmnCode, verifiedAt: expect.any(String) });
        const seen = JSON.stringify([saved.body, (await config(a, "get").expect(200)).body, await rows("SELECT * FROM store_payment_configs WHERE store_id = ?", [a.id])]);
        expect(seen).not.toContain(mine.hashSecret);

        for (const [answer, status, code] of [["rejected", 422, "VNPAY_REJECTED"], ["unreachable", 503, "VNPAY_UNREACHABLE"]] as const) {
            verdict.mockResolvedValue(answer);
            const refused = await config(a, "put", merchant("C")).expect(status);
            expect(refused.body.error.code).toBe(code);
            expect((await config(a, "get")).body.data.tmnCode).toBe(mine.tmnCode);
        }
        expect((await rows("SELECT 1 FROM store_payment_configs WHERE store_id = ?", [a.id]))).toHaveLength(1);
    });

    it("keeps one merchant in use when two are saved at the same time", async () => {
        const answers = await Promise.all([config(a, "put", merchant("A")), config(a, "put", merchant("C"))]);
        expect(answers.map(({ status }) => status)).toEqual([200, 200]);
        expect(await rows("SELECT 1 FROM store_payment_configs WHERE store_id = ? AND is_active", [a.id])).toHaveLength(1);
        expect(await rows("SELECT 1 FROM store_payment_configs WHERE store_id = ? AND retired_at IS NOT NULL", [a.id])).toHaveLength(1);
    });

    it("cannot use a secret that was copied from another shop", async () => {
        for (const [shop, letter] of [[a, "A"], [b, "B"]] as const) await attach(shop, letter);
        await db.query(`UPDATE store_payment_configs c SET tmn_code = s.tmn_code, secret_ciphertext = s.secret_ciphertext
            FROM store_payment_configs s WHERE c.store_id = ? AND s.store_id = ?`, { replacements: [b.id, a.id] });
        expect(await modes(b)).toEqual(["cash_pickup"]);
        expect(await modes(a)).toEqual(["cash_pickup", "vnpay"]);
    });

    it("lets only the people who own the money read or change it", async () => {
        const seller = await openTestBuyer(persistence);
        await hireTestStaff(persistence, seller, { storeId: a.id, branchId: a.outlet, roleCode: "BRANCH_MANAGER" });
        for (const method of ["get", "put", "delete"] as const) {
            expect((await config(a, method, merchant("A"), bearer(seller)).expect(403)).body.error.code).toBe("FORBIDDEN");
            await config(a, method, merchant("A"), bearer(b.owner.accountId)).expect(401);
            await config(a, method, merchant("A"), bearer(buyer)).expect(401);
            // The public address of a shop has the same routes below it.
            await request(app)[method](at(a, "/payment-config/vnpay")).set("Authorization", bearer(buyer)).send(merchant("A")).expect(403);
        }
        expect(verdict).not.toHaveBeenCalled();
        for (const body of [{}, { tmnCode: "SHOPA001" }, { tmnCode: "too long a code", hashSecret: "x".repeat(32) }, { tmnCode: "SHOPA001", hashSecret: "has a space in the middle" },
            { ...merchant("A"), storeId: b.id }]) expect((await config(a, "put", body).expect(400)).body.error.code).toBe("INVALID_INPUT");
    });

    it("says so when the server has no key to lock secrets with, and still sells for cash", async () => {
        expect((await config(a, "get", undefined, undefined, bare).expect(200)).body.data).toMatchObject({ available: false, source: null });
        expect((await config(a, "put", merchant("A"), undefined, bare).expect(503)).body.error.code).toBe("PAYMENT_CONFIG_DISABLED");
        expect(verdict).not.toHaveBeenCalled();
        const mine = await attach(a, "A");
        const orderId = await order(a);
        const opened = await pay(a, orderId);
        // The same shop on a server that lost the key: no VNPay, no crash, and VNPay is asked to try again later.
        expect((await request(bare).get(at(a, "/payment-capabilities")).expect(200)).body.DT).toEqual({ vnPayEnabled: false });
        const answer = await request(bare).get("/api/v1/vnpay/ipn").query(signed(mine, { vnp_TxnRef: opened.reference, vnp_Amount: opened.amount })).expect(200);
        expect(answer.body.RspCode).toBe("99");
        expect(await ipn(mine, opened)).toBe("00");
    });
});
