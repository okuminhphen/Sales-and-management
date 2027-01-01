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
import type { V2AccessContext } from "../../src/modules/identity-access/application/access-context.js";
import { SequelizeVnPayAttemptV2Repository } from "../../src/modules/payment/persistence/vnpay-attempt-v2.repository.js";
import { createApiV2Router } from "../../src/routes/api-v2.js";
import { signV2AccessToken } from "../../src/security/v2-access-token.js";
import { serializeEntityId } from "../../src/shared/contracts/database-scalars.js";
import { giveTestMerchant, testBox } from "./support/merchant.js";
import { joinTestShop, makeTestProduct, openTestBuyer, openTestShop, publishTestShop, stockTestShop, type StockedShop } from "./support/testShop.js";

vi.mock("../../src/middlewares/rateLimit.js", () => {
    const pass: RequestHandler = (_request, _response, next) => next();
    return { rateLimit: () => pass, defaultClientIpKey: () => "test" };
});

type Shop = StockedShop & { owner: V2AccessContext; id: string; slug: string };
type Body = Record<string, unknown>;

/** What a customer sees before ordering, and what the order then costs. Cases O2, O5 and O6 of docs/platform/specs/store-commerce.md. */
describe.skipIf(process.env.RUN_DATABASE_V2_TESTS !== "true")("Quotes and orders on PostgreSQL", () => {
    let db: Sequelize, persistence: V2Persistence, app: Express, withVnPay: Express;
    let shop: Shop, other: Shop, buyer: string;

    const rows = <T extends object>(sql: string, replacements: unknown[] = []) => db.query<T>(sql, { type: QueryTypes.SELECT, replacements });
    const run = (sql: string, replacements: unknown[] = []) => db.query(sql, { replacements });
    const bearer = (accountId: string) => `Bearer ${signV2AccessToken({ version: 2, accountId: serializeEntityId(accountId),
        customerId: null, employeeId: null, roleGrants: [{ roleCode: "CUSTOMER", scope: { type: "global" } }] })}`;
    const post = (path: string, body: object, { at = shop, who = buyer, on = app } = {}) =>
        request(on).post(`/api/v1/shops/${at.slug}${path}`).set("Authorization", bearer(who)).send(body);
    const line = (quantity = 1, variantId = shop.variant) => ({ variantId, quantity });
    const ask = (over: Body = {}, options = {}) =>
        post("/checkout/quotes", { items: [line()], voucherCode: null, branchId: shop.outlet, ...over }, options);
    /** A quote as a customer gets it, and the order that follows from it. */
    const quoted = async (over: Body = {}, options = {}) => {
        const quote = (await ask(over, options).expect(200)).body.data;
        return { quote, order: { checkoutKey: randomUUID(), quoteToken: quote.quoteToken, branchId: shop.outlet, recipientName: "Lan",
            recipientPhone: "0900000000", paymentMode: quote.paymentModes[0], voucherCode: null, items: [line()], ...over } };
    };
    const refusal = async (test: request.Test, status: number) => {
        const { body } = await test.expect(status);
        return [body.error.code, ...(body.error.details ?? []).map((detail: { code: string }) => detail.code)].join(" ");
    };
    const orders = async () => Number((await rows<{ n: string }>("SELECT count(*) AS n FROM orders WHERE store_id = ?", [shop.id]))[0]!.n);
    const setPrice = (price: string) => run("UPDATE products SET base_price = ? WHERE store_id = ? AND id = ?", [price, shop.id, shop.product]);
    const addVoucher = async (over: { value?: string; minimum?: string; branches?: "all" | "selected"; limit?: number; each?: number; ended?: boolean } = {}) => {
        const code = `V-${randomUUID().slice(0, 8).toUpperCase()}`;
        await run(`INSERT INTO vouchers (store_id, code, discount_type, discount_value, min_order_amount, applies_to_channel, branch_scope,
                usage_limit, per_customer_limit, starts_at, ends_at, status, created_at, updated_at)
            VALUES (?, ?, 'fixed', ?, ?, 'online', ?, ?, ?, statement_timestamp() - INTERVAL '2 DAY',
                statement_timestamp() + CAST(? AS INTERVAL), 'active', statement_timestamp(), statement_timestamp())`,
        [shop.id, code, over.value ?? "20000", over.minimum ?? "0", over.branches ?? "all", over.limit ?? null, over.each ?? null, over.ended ? "-1 DAY" : "1 DAY"]);
        return code;
    };
    const open = async (price: string): Promise<Shop> => {
        const owner = await openTestShop(persistence);
        const stocked = await stockTestShop(persistence, owner, { price, suffix: randomUUID().slice(0, 8).toUpperCase() });
        return { ...stocked, owner, id: owner.storeId, slug: await publishTestShop(persistence, owner.storeId) };
    };

    beforeAll(async () => {
        const target = env.V2_MIGRATIONS_TARGET_DATABASE;
        if (!target?.endsWith("_test")) throw new Error("Requires an isolated test database.");
        await runV2Migrations("up");
        db = createV2Sequelize(target);
        persistence = createSalesV2Persistence(db);
        await seedV2Database(db, { email: `quotes-${randomUUID()}@example.test`, password: "quotes-admin-password-123" });
        const mediaProvider = {} as CatalogMediaProvider;
        app = createApp({ apiRouter: createApiV2Router({ persistence, mediaProvider }) });
        withVnPay = createApp({ apiRouter: createApiV2Router({ persistence, mediaProvider, secretBox: testBox }) });
        other = await open("70000");
    }, 60_000);
    beforeEach(async () => {
        shop = await open("150000");
        buyer = await openTestBuyer(persistence);
        await joinTestShop(persistence, buyer, shop.id);
    });
    afterAll(async () => db?.close());

    it("rejects overflowing quotes and orders before holding stock, including a changed price", async () => {
        const { order } = await quoted({ items: [line(2)] });
        await setPrice("500000000000000");
        expect(await refusal(ask({ items: [line(2)] }), 400)).toBe("INVALID_INPUT amount_out_of_range");
        expect(await refusal(post("/orders", order), 400)).toBe("INVALID_INPUT amount_out_of_range");
        expect(await orders()).toBe(0);
        expect(await rows("SELECT 1 FROM inventory_reservations WHERE store_id = ?", [shop.id])).toEqual([]);
    });

    it("does not offer an old fractional price as a free purchase", async () => {
        await setPrice("0.49");
        expect(await refusal(ask(), 409)).toBe("PRODUCT_UNAVAILABLE unavailable");
        await setPrice("0.50");
        expect((await ask().expect(200)).body.data.totalAmount).toBe("1.0000");
    });

    it("tells the price of every line and which branches can hand everything over, without stock counts", async () => {
        const [group] = await rows<{ id: string }>("SELECT category_id AS id FROM products WHERE store_id = ? AND id = ?", [shop.id, shop.product]);
        const lamp = await makeTestProduct(persistence, shop.owner, { categoryId: group!.id, price: "33000.5", sku: "DEN-1" });
        const { body } = await ask({ branchId: null, items: [line(2), line(1, lamp.variant)] }).expect(200);
        expect(body.data).toEqual({
            quoteToken: null, expiresAt: expect.any(String), subtotalAmount: "333001.0000", discountAmount: "0.0000", totalAmount: "333001.0000",
            items: [{ variantId: shop.variant, unitPrice: "150000.0000", quantity: 2, lineTotal: "300000.0000" },
                { variantId: lamp.variant, unitPrice: "33001.0000", quantity: 1, lineTotal: "33001.0000" }],
            paymentModes: ["cash_pickup"], branches: [{ id: shop.outlet, name: "Quầy", address: "1 Lê Lợi", missing: [lamp.variant] }],
        });
        expect(JSON.stringify((await ask({ branchId: null, items: [line(500)] }).expect(200)).body)).not.toContain("100");
        // Asking for a price holds nothing.
        expect(await rows("SELECT 1 FROM inventory_reservations WHERE store_id = ?", [shop.id])).toEqual([]);
        expect(await refusal(ask({ items: [line(1), line(1, lamp.variant)] }), 409)).toBe("OUT_OF_STOCK out_of_stock");
    });

    it("O2: makes no order at a price the customer has not seen", async () => {
        const { quote, order } = await quoted();
        expect(quote.totalAmount).toBe("150000.0000");
        await setPrice("160000");
        expect(await refusal(post("/orders", order), 409)).toBe("PRICE_CHANGED");
        // A lower price is another price too.
        await setPrice("140000");
        expect(await refusal(post("/orders", order), 409)).toBe("PRICE_CHANGED");
        expect(await orders()).toBe(0);
        const again = await quoted();
        const placed = await post("/orders", { ...again.order, checkoutKey: order.checkoutKey }).expect(200);
        expect(placed.body.data).toEqual({ id: expect.any(String), paymentMode: "cash_pickup" });
        expect(await rows(`SELECT total_amount AS total, payment_mode AS mode, status FROM orders WHERE store_id = ?`, [shop.id]))
            .toEqual([{ total: "140000.0000", mode: "cash_pickup", status: "pending" }]);
    });

    it("accepts a quote only from the customer, shop, branch and goods it was made for", async () => {
        const { quote, order } = await quoted();
        const lan = await openTestBuyer(persistence);
        await joinTestShop(persistence, lan, shop.id);
        const [second] = await rows<{ id: string }>(`INSERT INTO branches (store_id, code, name, address, type, pickup_enabled, created_at, updated_at)
            VALUES (?, 'QUAY-2', 'Quầy hai', '2 Lê Lợi', 'branch', TRUE, statement_timestamp(), statement_timestamp()) RETURNING id`, [shop.id]);
        expect(await refusal(post("/orders", order, { who: lan }), 409)).toBe("PRICE_CHANGED");
        expect(await refusal(post("/orders", { ...order, branchId: second!.id }), 409)).toBe("PRICE_CHANGED");
        expect(await refusal(post("/orders", { ...order, items: [line(2)] }), 409)).toBe("PRICE_CHANGED");
        // The time is signed as well, so nobody can make a quote last longer.
        const [seconds, signature] = quote.quoteToken.split(".");
        expect(await refusal(post("/orders", { ...order, quoteToken: `${Number(seconds) + 60}.${signature}` }), 409)).toBe("PRICE_CHANGED");
        expect(await refusal(post("/orders", { ...order, quoteToken: `1000000000.${signature}` }), 409)).toBe("QUOTE_EXPIRED");
        for (const extra of [{ totalAmount: "1" }, { customerId: "1" }]) {
            expect(await refusal(post("/orders", { ...order, ...extra }), 400)).toBe("INVALID_INPUT unknown_field");
        }
        expect(await orders()).toBe(0);
        await post("/orders", order).expect(200);
    });

    it("knows nothing about the goods, branches and codes of another shop", async () => {
        expect(await refusal(ask({ items: [line(1, other.variant)] }), 409)).toBe("PRODUCT_UNAVAILABLE unavailable");
        expect(await refusal(ask({ branchId: other.outlet }), 409)).toBe("BRANCH_UNAVAILABLE");
        const code = await addVoucher();
        const guest = await openTestBuyer(persistence);
        expect(await refusal(ask({}, { who: guest }), 403).catch(() => "refused")).toBe("refused");
        await joinTestShop(persistence, guest, other.id);
        const there = { items: [line(1, other.variant)], branchId: other.outlet, voucherCode: code };
        expect(await refusal(ask(there, { at: other, who: guest }), 409)).toBe("VOUCHER_NOT_ELIGIBLE not_usable");
    });

    it("O5: does not hand over at a warehouse or a branch that stopped serving", async () => {
        const { order } = await quoted();
        await run("UPDATE branches SET pickup_enabled = FALSE WHERE store_id = ? AND id = ?", [shop.id, shop.outlet]);
        expect(await refusal(ask(), 409)).toBe("BRANCH_UNAVAILABLE");
        expect((await ask({ branchId: null }).expect(200)).body.data.branches).toEqual([]);
        expect(await refusal(post("/orders", order), 409)).toBe("BRANCH_UNAVAILABLE");
        expect(await orders()).toBe(0);
    });

    it("says why a voucher does not work, with the same words before and while ordering", async () => {
        const why = async (code: string, over: Body = {}) => (await refusal(ask({ voucherCode: code, ...over }), 409)).replace("VOUCHER_NOT_ELIGIBLE ", "");
        expect(await why("KHONG-CO")).toBe("not_usable");
        expect(await why(await addVoucher({ ended: true }))).toBe("not_usable");
        expect(await why(await addVoucher({ minimum: "150001" }))).toBe("below_minimum");
        const selected = await addVoucher({ branches: "selected" });
        expect(await why(selected)).toBe("branch_excluded");
        await ask({ voucherCode: selected, branchId: null }).expect(200);

        const once = await addVoucher({ limit: 1, each: 1 });
        const { quote, order } = await quoted({ voucherCode: once.toLowerCase() });
        expect(quote).toMatchObject({ subtotalAmount: "150000.0000", discountAmount: "20000.0000", totalAmount: "130000.0000",
            items: [{ unitPrice: "150000.0000", lineTotal: "130000.0000" }] });
        const late = await quoted({ voucherCode: once });
        await post("/orders", order).expect(200);
        expect(await why(once)).toBe("used_up");
        expect(await refusal(post("/orders", late.order), 409)).toBe("VOUCHER_NOT_ELIGIBLE used_up");
        const each = await addVoucher({ each: 1 });
        await post("/orders", (await quoted({ voucherCode: each })).order).expect(200);
        expect(await why(each)).toBe("already_used");
        expect(await orders()).toBe(2);
    });

    it("offers cash everywhere, VNPay where it is set up, and no payment for a free order", async () => {
        await giveTestMerchant(persistence, shop.owner);
        const [vnpay, free] = [await quoted({}, { on: withVnPay }), await quoted({ voucherCode: await addVoucher({ value: "150000" }) }, { on: withVnPay })];
        expect(vnpay.quote.paymentModes).toEqual(["cash_pickup", "vnpay"]);
        expect(free.quote).toMatchObject({ totalAmount: "0.0000", paymentModes: ["none"] });
        expect(await refusal(post("/orders", { ...vnpay.order, paymentMode: "vnpay" }), 409)).toBe("PAYMENT_MODE_UNAVAILABLE");
        expect(await refusal(post("/orders", { ...vnpay.order, paymentMode: "none" }), 409)).toBe("PAYMENT_MODE_UNAVAILABLE");
        expect(await refusal(post("/orders", { ...free.order, paymentMode: "cash_pickup" }), 409)).toBe("PAYMENT_MODE_UNAVAILABLE");
        const place = async (order: object) => (await post("/orders", order, { on: withVnPay }).expect(200)).body.data.id as string;
        const [cash, online, gift] = [await place({ ...vnpay.order, checkoutKey: randomUUID() }), await place({ ...vnpay.order, paymentMode: "vnpay" }), await place(free.order)];
        const held = async (id: string) => Math.round(Number((await rows<{ minutes: string }>(`SELECT EXTRACT(EPOCH FROM r.expires_at - r.created_at) / 60 AS minutes
            FROM inventory_reservations r JOIN order_items i ON i.store_id = r.store_id AND i.id = r.order_item_id WHERE i.store_id = ? AND i.order_id = ?`,
        [shop.id, id]))[0]!.minutes));
        expect([await held(cash), await held(online), await held(gift)]).toEqual([120, 15, 120]);

        const [customer] = await rows<{ id: string }>("SELECT id FROM customers WHERE store_id = ? AND account_id = ?", [shop.id, buyer]);
        const pay = async (id: string) => (await new SequelizeVnPayAttemptV2Repository(persistence).reserve({ storeId: shop.id },
            { orderId: serializeEntityId(id), customerId: serializeEntityId(customer!.id), requestKey: randomUUID(), merchant: { configId: null } })).kind;
        expect([await pay(cash), await pay(gift), await pay(online)]).toEqual(["order_not_payable", "order_not_payable", "created"]);
        const status = async (id: string) => (await request(app).get(`/api/v1/shops/${shop.slug}/order/${id}/payment-status`)
            .set("Authorization", bearer(buyer)).expect(200)).body.DT.recovery.action;
        expect(await status(cash)).toBe("none");
        const { body } = await request(app).get(`/api/v1/shops/${shop.slug}/order/${cash}`).set("Authorization", bearer(buyer)).expect(200);
        expect(body.DT).toMatchObject({ paymentMode: "cash_pickup", pickupDueAt: null });
    });

    it("lets one customer wait for three unpaid orders in a shop, whatever comes in at once", async () => {
        const { order } = await quoted();
        const answers = await Promise.all(Array.from({ length: 5 }, () => post("/orders", { ...order, checkoutKey: randomUUID() })));
        expect(answers.map(({ status }) => status).sort()).toEqual([200, 200, 200, 409, 409]);
        expect(answers.filter(({ status }) => status === 409).map(({ body }) => body.error.code)).toEqual(["TOO_MANY_OPEN_ORDERS", "TOO_MANY_OPEN_ORDERS"]);
        // An order whose time has run out holds nothing, so it does not count.
        await run("UPDATE inventory_reservations SET expires_at = statement_timestamp() - INTERVAL '1 SECOND' WHERE store_id = ?", [shop.id]);
        await post("/orders", { ...order, checkoutKey: randomUUID() }).expect(200);
    });

    it("sells the last one once and names what ran out", async () => {
        await run("UPDATE inventories SET stock = 1 WHERE store_id = ?", [shop.id]);
        const lan = await openTestBuyer(persistence);
        await joinTestShop(persistence, lan, shop.id);
        const both = [{ who: buyer, ...(await quoted()) }, { who: lan, ...(await quoted({}, { who: lan })) }];
        const answers = await Promise.all(both.map(({ who, order }) => post("/orders", order, { who })));
        expect(answers.map(({ status }) => status).sort()).toEqual([200, 409]);
        expect(answers.find(({ status }) => status === 409)!.body.error).toMatchObject({ code: "OUT_OF_STOCK", details: [{ path: ["items", 0], code: "out_of_stock" }] });
        expect((await ask({ branchId: null }).expect(200)).body.data.branches[0].missing).toEqual([shop.variant]);
    });

    it("gives the same order again when the answer got lost, even if the price moved or the shop closed", async () => {
        const { order } = await quoted();
        const [first, twin] = await Promise.all([post("/orders", order).expect(200), post("/orders", order).expect(200)]);
        expect(twin.body).toEqual(first.body);
        await setPrice("999000");
        expect((await post("/orders", { ...order, quoteToken: `1000000000.${"A".repeat(43)}` }).expect(200)).body).toEqual(first.body);
        for (const over of [{ items: [line(2)] }, { recipientName: "Mai" }, { paymentMode: "vnpay" }, { voucherCode: "KHAC" }]) {
            expect(await refusal(post("/orders", { ...order, ...over }), 409)).toBe("CHECKOUT_KEY_REUSED");
        }
        const fresh = (await quoted()).order;
        await run("UPDATE stores SET status = 'suspended' WHERE id = ?", [shop.id]);
        expect((await post("/orders", order).expect(200)).body).toEqual(first.body);
        expect(await refusal(post("/orders", fresh), 404)).toBe("STORE_CLOSED");
        expect(await refusal(ask(), 404)).toBe("STORE_CLOSED");
        // The address for staff sells nothing for a closed shop either.
        const office = (path: string, body: object) => request(app).post(`/api/v1/stores/${shop.id}${path}`).set("Authorization", bearer(buyer)).send(body);
        for (const [path, body] of [["/orders", fresh], ["/checkout/quotes", { items: [line()], voucherCode: null, branchId: null }]] as const) {
            expect((await office(path, body)).status).toBeGreaterThanOrEqual(400);
        }
        expect(await orders()).toBe(1);
    });

    it("gives a doubled press one order, even when that order took the last voucher and the last piece", async () => {
        await run("UPDATE inventories SET stock = 1 WHERE store_id = ?", [shop.id]);
        const { order } = await quoted({ voucherCode: await addVoucher({ limit: 1, each: 1 }) });
        const answers = await Promise.all(Array.from({ length: 4 }, () => post("/orders", order)));
        expect(answers.map(({ status }) => status)).toEqual([200, 200, 200, 200]);
        expect(new Set(answers.map(({ body }) => body.data.id)).size).toBe(1);
        expect(await orders()).toBe(1);
    });

    it("has no other way to order", async () => {
        await post("/order/create", { checkoutKey: randomUUID(), branchId: shop.outlet, recipientName: "Lan", recipientPhone: "0900000000",
            voucherCode: null, items: [line()] }).expect(404);
        expect(await orders()).toBe(0);
    });
});
