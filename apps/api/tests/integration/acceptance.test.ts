import { createHmac, randomBytes, randomUUID } from "node:crypto";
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
import type { V2AccessContext } from "../../src/modules/identity-access/application/access-context.js";
import { VnPayGatewayV2 } from "../../src/infrastructure/payment/vnpay-gateway-v2.js";
import { createApiV2Router } from "../../src/routes/api-v2.js";
import { signV2AccessToken } from "../../src/security/v2-access-token.js";
import { serializeEntityId } from "../../src/shared/contracts/database-scalars.js";
import { buyOverHttp } from "./support/checkout.js";
import { testBox } from "./support/merchant.js";
import { joinTestShop, openTestBuyer, openTestShop, publishTestShop, stockTestShop, type StockedShop } from "./support/testShop.js";

vi.mock("../../src/middlewares/rateLimit.js", () => {
    const pass: RequestHandler = (_request, _response, next) => next();
    return { rateLimit: () => pass, defaultClientIpKey: () => "test" };
});

type Merchant = { tmnCode: string; hashSecret: string };
type Shop = StockedShop & { id: string; slug: string; owner: V2AccessContext; merchant: Merchant };
const bearer = (accountId: string) => `Bearer ${signV2AccessToken({ version: 2, accountId: serializeEntityId(accountId), customerId: null, employeeId: null,
    roleGrants: [{ roleCode: "CUSTOMER", scope: { type: "global" } }] })}`;
const newMerchant = (): Merchant => ({ tmnCode: randomUUID().slice(0, 8).toUpperCase(), hashSecret: randomBytes(24).toString("hex") });

/** Cases A, D and G of docs/platform/plan.md, over HTTP only, the way the pages of the shops use the API. */
describe.skipIf(process.env.RUN_DATABASE_V2_TESTS !== "true")("Two shops from the first order to the report", () => {
    let db: Sequelize, persistence: V2Persistence, app: Express;
    let may: Shop, nep: Shop, code: string;

    const rows = <T extends object>(sql: string, replacements: unknown[] = []) => db.query<T>(sql, { type: QueryTypes.SELECT, replacements });
    const buying = (who: string, shop: Shop) => (path: string, body: object) =>
        request(app).post(`/api/v1/shops/${shop.slug}${path}`).set("Authorization", bearer(who)).send(body);
    const running = (shop: Shop, method: "get" | "post" | "put", path: string, body?: object, who = shop.owner.accountId) =>
        request(app)[method](`/api/v1/stores/${shop.id}${path}`).set("Authorization", bearer(who)).send(body);
    const customer = async () => {
        const who = await openTestBuyer(persistence);
        for (const { id } of [may, nep]) await joinTestShop(persistence, who, id);
        return who;
    };
    const buy = (who: string, shop: Shop, more: object = {}) => buyOverHttp(buying(who, shop),
        { branchId: shop.outlet, items: [{ variantId: shop.variant, quantity: 1 }], voucherCode: code, paymentMode: "vnpay", ...more });
    const ipn = async (by: Merchant, paymentUrl: string) => {
        const { vnp_TxnRef = "", vnp_Amount = "" } = Object.fromEntries(new URL(paymentUrl).searchParams);
        const told = { vnp_TmnCode: by.tmnCode, vnp_ResponseCode: "00", vnp_TransactionStatus: "00", vnp_TransactionNo: "14000001", vnp_TxnRef, vnp_Amount };
        const text = new URLSearchParams(Object.entries(told).sort(([a], [b]) => a < b ? -1 : 1)).toString();
        const vnp_SecureHash = createHmac("sha512", by.hashSecret).update(text, "utf8").digest("hex");
        return (await request(app).get("/api/v1/vnpay/ipn").query({ ...told, vnp_SecureHash }).expect(200)).body.RspCode as string;
    };
    const payFor = async (who: string, shop: Shop, orderId: string) =>
        (await buying(who, shop)("/create-payment-url", { orderId, requestKey: randomUUID() }).expect(200)).body.vnpUrl as string;
    const adjust = (shop: Shop, variantId: string, quantityDelta: number) => running(shop, "post", "/stock-adjustments",
        { branchId: shop.outlet, variantId, quantityDelta, reason: "Kiểm kho" }).set("Idempotency-Key", randomUUID()).expect(200);
    const sales = async (shop: Shop) => {
        const [today, tomorrow] = [0, 1].map((days) => new Date(Date.now() + (7 + 24 * days) * 3_600_000).toISOString().slice(0, 10));
        const { sales, orders, refunds } = (await running(shop, "get", `/reports/sales?from=${today}&to=${tomorrow}`).expect(200)).body.data;
        return { sales, orders, refunds };
    };
    const totalOf = async (shop: Shop, orderId: string) => (await rows<{ total: string }>("SELECT total_amount AS total FROM orders WHERE store_id = ? AND id = ?",
        [shop.id, orderId]))[0]?.total;
    const stock = async (shop: Shop) => (await rows<{ stock: number; held: number }>(`SELECT i.stock, (SELECT COALESCE(SUM(quantity), 0)::int
            FROM inventory_reservations h WHERE h.store_id = i.store_id AND h.inventory_id = i.id AND h.status = 'active') AS held
        FROM inventories i WHERE i.store_id = ? AND i.product_variant_id = ?`, [shop.id, shop.variant]))[0]!;

    beforeAll(async () => {
        const target = env.V2_MIGRATIONS_TARGET_DATABASE;
        if (!target?.endsWith("_test")) throw new Error("Requires an isolated test database.");
        await runV2Migrations("up");
        db = createV2Sequelize(target);
        persistence = createSalesV2Persistence(db);
        await seedV2Database(db, { email: `acceptance-${randomUUID()}@example.test`, password: "acceptance-admin-password-123" });
        const paymentGateway = new VnPayGatewayV2({ ...newMerchant(), paymentUrl: "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html",
            returnUrl: "http://localhost:3000/api/v1/payment-return" });
        app = createApp({ apiRouter: createApiV2Router({ persistence, mediaProvider: {} as CatalogMediaProvider, paymentGateway, secretBox: testBox,
            checkMerchant: async () => "accepted" }) });
    }, 60_000);
    beforeEach(async () => {
        // The same SKU, product address, branch code and voucher in both shops. Only the price differs.
        const suffix = randomUUID().slice(0, 8).toUpperCase();
        code = `TET-${suffix}`;
        const open = async (industry: "general" | "furniture", price: string): Promise<Shop> => {
            const owner = await openTestShop(persistence, industry);
            const stocked = await stockTestShop(persistence, owner, { price, suffix });
            const shop = { ...stocked, owner, id: owner.storeId, slug: await publishTestShop(persistence, owner.storeId), merchant: newMerchant() };
            await db.query(`INSERT INTO vouchers (store_id, code, discount_type, discount_value, min_order_amount, applies_to_channel, branch_scope,
                    usage_limit, starts_at, ends_at, status, created_at, updated_at)
                VALUES (?, ?, 'fixed', 10000, 0, 'online', 'all', 5, statement_timestamp() - INTERVAL '1 DAY', statement_timestamp() + INTERVAL '1 DAY',
                    'active', statement_timestamp(), statement_timestamp())`, { replacements: [shop.id, code] });
            await running(shop, "put", "/payment-config/vnpay", shop.merchant).expect(200);
            return shop;
        };
        [may, nep] = [await open("general", "150000"), await open("furniture", "900000")];
        await adjust(may, may.variant, -99);
    }, 60_000);
    afterAll(async () => db?.close());

    it("sells the last piece once, gives the money back, sells it again and reports both", async () => {
        const [lan, minh] = [await customer(), await customer()];
        const checkoutKey = randomUUID();
        const both = await Promise.all([buy(lan, may, { checkoutKey }), buy(minh, may)]);
        expect(both.map(({ status }) => status).sort()).toEqual([200, 409]);
        const [winner, loser] = both[0].status === 200 ? [lan, minh] : [minh, lan];
        const first = both.find(({ status }) => status === 200)!.body.data as { id: string };
        expect(await totalOf(may, first.id)).toBe("140000.0000");
        expect(await stock(may)).toEqual({ stock: 1, held: 1 });

        // The other shop has the same names and takes the same key, at its own price.
        const other = (await buy(lan, nep, { checkoutKey })).body.data as { id: string };
        expect(await totalOf(nep, other.id)).toBe("890000.0000");

        const page = await payFor(winner, may, first.id);
        expect([await ipn(nep.merchant, page), await ipn(may.merchant, page), await ipn(may.merchant, page)]).toEqual(["97", "00", "02"]);
        const paid = (await running(may, "get", `/orders/${first.id}/payments`).expect(200)).body.data.payments;
        expect(paid).toMatchObject([{ status: "completed", amount: "140000.0000" }]);

        // An id of one shop opens nothing in the other.
        await buying(winner, nep)("/create-payment-url", { orderId: first.id, requestKey: randomUUID() }).expect(403);
        for (const [method, path] of [["get", `/orders/${first.id}/payments`], ["post", `/orders/${first.id}/confirm`], ["get", `/catalog/products/${may.product}`]] as const)
            await running(nep, method, path, {}).expect(404);
        await running(may, "get", "/orders", undefined, nep.owner.accountId).expect(401);

        // The piece turns out to be broken, so the money goes back. Then it is repaired and the other customer gets it.
        await running(may, "post", `/orders/${first.id}/exception`, { reason: "Hỏng chân" }).expect(200);
        const refund = (await running(may, "post", `/payments/${paid[0].id}/refunds`, { reason: "Hỏng chân" }).expect(200)).body.data;
        for (let twice = 0; twice < 2; twice += 1) await running(may, "post", `/refunds/${refund.id}/complete`, { reference: "CK-1" }).expect(200);
        expect(await stock(may)).toEqual({ stock: 1, held: 0 });

        const second = (await buy(loser, may, { paymentMode: "cash_pickup" })).body.data.id as string;
        for (const [step, body] of [["confirm", {}], ["ready", {}], ["handover", { cashReceived: "140000.0000" }]] as const)
            await running(may, "post", `/orders/${second}/${step}`, body).expect(200);
        expect(await stock(may)).toEqual({ stock: 0, held: 0 });
        expect(await sales(may)).toMatchObject({ sales: "140000.0000", orders: 1, refunds: "140000.0000" });
        expect(await sales(nep)).toMatchObject({ sales: "0.0000", orders: 0, refunds: "0.0000" });
        expect(await rows("SELECT status, COUNT(*)::int AS count FROM voucher_redemptions WHERE store_id = ? GROUP BY status ORDER BY status", [may.id]))
            .toEqual([{ status: "redeemed", count: 1 }, { status: "released", count: 1 }]);
    }, 60_000);

    it("sells different kinds of goods of a mixed shop in one order", async () => {
        const [{ id: categoryId }] = await rows<{ id: string }>(`SELECT c.id FROM categories c JOIN industry_profiles p ON p.id = c.catalog_profile_id
            WHERE c.store_id = ? AND p.code = 'electronics' LIMIT 1`, [may.id]) as [{ id: string }];
        const phone = (await running(may, "post", "/catalog/products", { name: "Máy Nova", categoryId, status: "active", productKind: "phone", basePrice: "9000000",
            attributes: { brand: "Nova", model: "N1" }, options: [{ axis: "storageGb", values: [128, 256] }],
            variants: [{ sku: "NOVA-128", choices: { storageGb: 128 } }, { sku: "NOVA-256", choices: { storageGb: 256 }, priceOverride: "10500000" }] }).expect(201)).body.data;
        const big = phone.variants[1].id as string;
        await adjust(may, big, 5);

        const list = async (query: string) => (await request(app).get(`/api/v1/shops/${may.slug}/products${query}`).expect(200)).body.data.items
            .map(({ name }: { name: string }) => name).sort();
        expect([await list(""), await list("?productKind=phone"), await list("?productKind=chair")]).toEqual([["Ghế", "Máy Nova"], ["Máy Nova"], ["Ghế"]]);

        const lan = await customer();
        const placed = await buy(lan, may, { voucherCode: null, items: [{ variantId: may.variant, quantity: 1 }, { variantId: big, quantity: 2 }] });
        const orderId = placed.body.data.id as string;
        expect(await totalOf(may, orderId)).toBe("21150000.0000");
        expect(await ipn(may.merchant, await payFor(lan, may, orderId))).toBe("00");
        for (const step of ["confirm", "ready", "handover"]) await running(may, "post", `/orders/${orderId}/${step}`, step === "handover" ? { cashReceived: null } : {}).expect(200);
        expect(await rows(`SELECT i.stock FROM inventories i WHERE i.store_id = ? AND i.product_variant_id IN (?, ?) ORDER BY i.stock`, [may.id, may.variant, big]))
            .toEqual([{ stock: 0 }, { stock: 3 }]);
        expect(await sales(may)).toMatchObject({ sales: "21150000.0000", orders: 1 });
    }, 60_000);
});
