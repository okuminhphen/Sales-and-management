import axios from "axios";
import { randomUUID } from "node:crypto";
import type { Express, RequestHandler } from "express";
import { QueryTypes, type Sequelize } from "sequelize";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { createV2Sequelize } from "../../src/database/v2/connection.js";
import { runV2Migrations } from "../../src/database/v2/migrate.js";
import { createSalesV2Persistence } from "../../src/database/v2/models.js";
import { logger } from "../../src/observability/logger.js";
import type { V2Persistence } from "../../src/database/v2/persistence.js";
import { seedV2Database } from "../../src/database/v2/seed.js";
import type { CatalogMediaProvider } from "../../src/modules/catalog/application/catalog-media-provider.js";
import type { V2AccessContext } from "../../src/modules/identity-access/application/access-context.js";
import { bcryptPasswordHasher } from "../../src/modules/identity-access/application/password-hasher.js";
import { SequelizeV2AccessContextRepository } from "../../src/modules/identity-access/persistence/v2-access-context.repository.js";
import type { VnPayGatewayPort } from "../../src/modules/payment/application/vnpay-gateway.port.js";
import { createApiV2Router } from "../../src/routes/api-v2.js";
import { signV2AccessToken } from "../../src/security/v2-access-token.js";
import { serializeEntityId, serializeMoney } from "../../src/shared/contracts/database-scalars.js";
import { joinTestShop, openTestBuyer, openTestShop, publishTestShop, stockTestShop, type StockedShop } from "./support/testShop.js";

// The login limit needs Redis and has its own tests.
vi.mock("../../src/middlewares/rateLimit.js", () => {
    const pass: RequestHandler = (_request, _response, next) => next();
    return { rateLimit: () => pass, defaultClientIpKey: () => "test" };
});

type Side = { owner: V2AccessContext; slug: string; shop: StockedShop };
const password = "lan-password-123";
const adminPassword = "scope-admin-password-123";
const missing = { error: { code: "STORE_NOT_FOUND", message: "Store not found" } };

describe.skipIf(process.env.RUN_DATABASE_V2_TESTS !== "true")("Two shops behind their own addresses on PostgreSQL", () => {
    let db: Sequelize;
    let persistence: V2Persistence;
    let app: Express;
    let happyshop: V2AccessContext, adminId: string, adminEmail: string, passwordHash: string;
    let a: Side, b: Side;
    /** Lan already buys in shop A. She has never used shop B. */
    let lan: string, lanEmail: string, lanInA: V2AccessContext;
    let verified: ReturnType<VnPayGatewayPort["verifyCallback"]>;

    const rows = <T extends object>(sql: string, replacements: unknown[] = []) =>
        db.query<T>(sql, { type: QueryTypes.SELECT, replacements });
    const run = (sql: string, replacements: unknown[] = []) => db.query(sql, { replacements });
    const at = (side: { slug: string }, path = "") => `/api/v1/shops/${side.slug}${path}`;
    const bearer = (accountId: string) => `Bearer ${signV2AccessToken({ version: 2, accountId, customerId: null, employeeId: null,
        roleGrants: [{ roleCode: "CUSTOMER", scope: { type: "global" } }] })}`;
    const as = (accountId: string, test: request.Test) => test.set("Authorization", bearer(accountId));
    const signIn = (side: { slug: string }, emailOrPhone: string, secret = password) =>
        request(app).post(at(side, "/login")).send({ emailOrPhone, password: secret });
    const profiles = (accountId: string) => rows<Record<string, unknown>>(
        `SELECT store_id AS "storeId", full_name AS "fullName", phone, status, loyalty_points AS points
         FROM customers WHERE account_id = ? ORDER BY id`, [accountId]);
    const ids = (body: { DT: { id: string }[] }) => body.DT.map(({ id }) => id);

    beforeAll(async () => {
        const target = env.V2_MIGRATIONS_TARGET_DATABASE;
        if (!target?.endsWith("_test")) throw new Error("Requires an isolated test database.");
        await runV2Migrations("up");
        db = createV2Sequelize(target);
        persistence = createSalesV2Persistence(db);
        adminEmail = `web-admin-${randomUUID()}@example.test`;
        await seedV2Database(db, { email: adminEmail, password: adminPassword });
        adminId = (await rows<{ id: string }>("SELECT id FROM accounts WHERE email = ?", [adminEmail]))[0]!.id;
        happyshop = (await new SequelizeV2AccessContextRepository(persistence).findActiveByAccountId(adminId))!;
        passwordHash = await bcryptPasswordHasher.hash(password);
        const paymentGateway: VnPayGatewayPort = { verifyCallback: () => verified,
            createPaymentUrl: () => { throw new Error("Not used."); } };
        app = createApp({ apiRouter: createApiV2Router({ persistence, paymentGateway, mediaProvider: {} as CatalogMediaProvider }) });
    }, 60_000);
    beforeEach(async () => {
        const suffix = randomUUID().slice(0, 8).toUpperCase();
        const open = async (price: string): Promise<Side> => {
            const owner = await openTestShop(persistence);
            const shop = await stockTestShop(persistence, owner, { price, suffix });
            await run(`INSERT INTO vouchers (store_id, code, discount_type, discount_value, min_order_amount, applies_to_channel,
                    branch_scope, usage_limit, starts_at, ends_at, status, created_at, updated_at)
                VALUES (?, ?, 'percent', 10, '0.0000', 'online', 'all', 10, statement_timestamp() - INTERVAL '1 DAY',
                    statement_timestamp() + INTERVAL '1 DAY', 'active', statement_timestamp(), statement_timestamp())`,
            [owner.storeId, `SALE-${owner.storeId}`]);
            return { owner, shop, slug: await publishTestShop(persistence, owner.storeId) };
        };
        a = await open("100.0000");
        b = await open("200.0000");
        lan = await openTestBuyer(persistence, passwordHash);
        lanEmail = (await rows<{ email: string }>("SELECT email FROM accounts WHERE id = ?", [lan]))[0]!.email;
        lanInA = await joinTestShop(persistence, lan, a.owner.storeId);
    }, 30_000);
    afterEach(() => vi.restoreAllMocks());
    afterAll(async () => db?.close());

    it("opens an address only while its shop is published and active", async () => {
        const paths = ["", "/products", `/products/${a.shop.product}`, "/voucher/read", "/profile", "/payment-return", "/not-a-route"];
        const unknown = async (slug: string) => {
            for (const path of paths) expect((await as(lan, request(app).get(at({ slug }, path))).expect(404)).body).toEqual(missing);
            expect((await signIn({ slug }, lanEmail).expect(404)).body).toEqual(missing);
        };
        expect((await request(app).get(at(a)).expect(200)).body)
            .toEqual({ data: { storeId: a.owner.storeId, slug: a.slug, name: "Nếp", open: true, page: expect.any(Object) } });
        // Happyshop was open before anyone could design a page, and says so.
        expect((await request(app).get(at({ slug: "happyshop" })).expect(200)).body)
            .toMatchObject({ data: { storeId: happyshop.storeId, slug: "happyshop", open: true, page: null } });

        const stranger = await openTestBuyer(persistence, passwordHash);
        const [{ email: strangerEmail }] = await rows<{ email: string }>("SELECT email FROM accounts WHERE id = ?", [stranger]) as [{ email: string }];
        // Lan bought here, so she keeps a way to her orders. Nobody else gets in, and nothing is sold.
        const closed = async () => {
            expect((await request(app).get(at(a)).expect(200)).body).toEqual({ data: { storeId: a.owner.storeId, slug: a.slug, name: "Nếp", open: false, page: null } });
            const { token, customerId } = (await signIn(a, lanEmail).expect(200)).body.DT;
            const own = (path: string) => request(app).get(at(a, path)).set("Authorization", `Bearer ${token}`);
            expect(customerId).toBe(lanInA.customerId);
            await own("/profile").expect(200);
            await own(`/order/read/${customerId}`).expect(200);
            for (const path of ["/products", `/products/${a.shop.product}`, "/voucher/read", `/cart/read/${customerId}`, "/not-a-route"]) {
                expect((await own(path).expect(404)).body.error.code).toBe("STORE_CLOSED");
            }
            await signIn(a, strangerEmail).expect(401);
            await as(stranger, request(app).get(at(a, "/order/read/1"))).expect((response) => expect(response.status).toBeGreaterThanOrEqual(401));
            expect(await rows("SELECT id FROM customers WHERE account_id = ? AND store_id = ?", [stranger, a.owner.storeId])).toEqual([]);
        };
        const live = "UPDATE storefronts SET live_revision_id = ? WHERE store_id = ?";
        const [{ revision }] = await rows<{ revision: string }>(
            "SELECT live_revision_id AS revision FROM storefronts WHERE store_id = ?", [a.owner.storeId]) as [{ revision: string }];
        await run(live, [null, a.owner.storeId]);
        await closed();
        await run(live, [revision, a.owner.storeId]);
        await run("UPDATE stores SET status = 'suspended' WHERE id = ?", [a.owner.storeId]);
        await closed();
        for (const slug of [`none-${randomUUID().slice(0, 8)}`, b.slug.toUpperCase(), "-", "a%00b", b.owner.storeId]) await unknown(slug);
        await request(app).get(at(b, "/products")).expect(200);
    });

    it("shows the published page and never the draft", async () => {
        const revision = async (config: object) => (await rows<{ id: string }>(`INSERT INTO storefront_revisions
                (store_id, industry_profile_id, template_version_id, parent_revision_id, source, config, created_by_account_id, created_at)
            SELECT store_id, industry_profile_id, template_version_id, id, 'manual', ?, created_by_account_id, statement_timestamp()
            FROM storefront_revisions WHERE store_id = ? ORDER BY id LIMIT 1 RETURNING id`, [JSON.stringify(config), a.owner.storeId]))[0]!.id;
        const point = (at: "live" | "draft", id: string) => run(`UPDATE storefronts SET ${at}_revision_id = ? WHERE store_id = ?`, [id, a.owner.storeId]);
        const page = async () => (await request(app).get(at(a)).expect(200)).body.data.page;
        // The starter is stored as version 1 and read as version 2.
        expect(await page()).toMatchObject({ schemaVersion: 2, palette: "cream", home: [{ type: "hero", title: "Một góc để trở về" }, { type: "finder" }, { type: "products" }] });

        const mine = { schemaVersion: 2, palette: "green", fontPair: "book", home: [{ type: "search", title: "Tìm ghế" }],
            listing: { layout: "rows", facets: ["widthCm"] }, detail: { layout: "specsFirst" } };
        const next = await revision(mine);
        await point("draft", next);
        expect((await page()).palette).toBe("cream");
        await point("live", next);
        expect(await page()).toEqual(mine);

        // A page nobody can read any more still leaves the shop open.
        await point("live", await revision({ schemaVersion: 9 }));
        const log = vi.spyOn(logger, "error").mockImplementation(() => undefined);
        expect(await page()).toMatchObject({ schemaVersion: 2, home: [{ type: "hero", title: "Nếp" }, {}, {}] });
        expect(log).toHaveBeenCalled();
    });

    it("serves the public routes of the shop in the address", async () => {
        const ai = vi.spyOn(axios, "get").mockResolvedValue({ data: [] });
        const chat = vi.spyOn(axios, "post").mockResolvedValue({ data: { reply: "Chào Lan", products: [] } });
        for (const [mine, other, price] of [[a, b, "100.0000"], [b, a, "200.0000"]] as const) {
            const get = async (path: string, status = 200) => (await request(app).get(at(mine, path)).expect(status)).body;
            expect((await get("/products")).data.items).toMatchObject([{ id: mine.shop.product, minPrice: price }]);
            // Two starters and the one of the stocked product.
            expect((await get("/category/read")).DT).toHaveLength(3);
            expect((await get(`/products/${mine.shop.product}`)).data.variants).toMatchObject([{ id: mine.shop.variant }]);
            expect((await get(`/product/${mine.shop.product}/availability`)).DT).toEqual([{ variantId: mine.shop.variant, available: 100 }]);
            expect(ids(await get("/branch/pickup/read"))).toEqual([mine.shop.outlet]);
            expect((await get("/voucher/read")).DT).toMatchObject([{ code: `SALE-${mine.owner.storeId}` }]);
            expect((await get("/banner/read/active")).DT).toEqual([]);
            expect((await get(`/review/product/${mine.shop.product}`)).EC).toBe(0);
            await get(`/products/${other.shop.product}`, 404);

            await get(`/product/recommend/${mine.shop.product}`);
            expect(ai.mock.lastCall![1]).toMatchObject({ params: { storeId: mine.owner.storeId } });
            await request(app).post(at(mine, "/bot/chat")).send({ message: "Có ghế không?" }).expect(200);
            expect(chat.mock.lastCall![2]).toMatchObject({ params: { storeId: mine.owner.storeId } });
        }
        // Addresses from before multi-store still mean happyshop.
        await request(app).get(`/api/v1/products/${a.shop.product}`).expect(404);
        expect((await request(app).get(at({ slug: "happyshop" }, "/products")).expect(200)).body)
            .toEqual((await request(app).get("/api/v1/products").expect(200)).body);
    });

    it("keeps the session, cart and orders of a customer in the shop of the address", async () => {
        const lanInB = await joinTestShop(persistence, lan, b.owner.storeId);
        for (const [side, self, other] of [[a, lanInA, lanInB], [b, lanInB, lanInA]] as const) {
            expect((await as(lan, request(app).get(at(side, "/profile"))).expect(200)).body.DT.customerId).toBe(self.customerId);
            await as(lan, request(app).get(at(side, `/user/${self.customerId}`))).expect(200);
            await as(lan, request(app).get(at(side, `/user/${other.customerId}`))).expect(403);
        }
        const add = (side: Side, variantId: string) => as(lan, request(app).put(at(side, `/cart/items/${variantId}`)))
            .send({ quantity: 2, from: 0 });
        await add(a, a.shop.variant).expect(200);
        await add(b, a.shop.variant).expect(404);
        expect((await as(lan, request(app).get(at(a, `/cart/read/${lanInA.customerId}`))).expect(200)).body.DT).toHaveLength(1);
        expect((await as(lan, request(app).get(at(b, `/cart/read/${lanInB.customerId}`))).expect(200)).body.DT).toEqual([]);

        const buy = (side: Side) => as(lan, request(app).post(at(side, "/order/create"))).send({ checkoutKey: randomUUID(),
            branchId: a.shop.outlet, recipientName: "Lan", recipientPhone: "0900000000", voucherCode: null,
            items: [{ variantId: a.shop.variant, quantity: 1 }] });
        const refused = await buy(b);
        expect(refused.status).toBeGreaterThanOrEqual(400);
        expect(refused.status).toBeLessThan(500);
        const orderId = (await buy(a).expect(200)).body.DT.orderId;
        await as(lan, request(app).get(at(a, `/order/${orderId}`))).expect(200);
        await as(lan, request(app).get(at(b, `/order/${orderId}`))).expect(404);
        // Without a shop the address means happyshop, where she has no profile.
        await as(lan, request(app).get(`/api/v1/order/${orderId}`)).expect(401);
        expect(await rows("SELECT store_id AS \"storeId\" FROM orders WHERE customer_id IN (?, ?)", [lanInA.customerId, lanInB.customerId]))
            .toEqual([{ storeId: a.owner.storeId }]);
    });

    it("opens an empty customer profile at the first sign-in to another shop", async () => {
        await run("UPDATE accounts SET username = ? WHERE id = ?", [`lan-${lan}`, lan]);
        await run("UPDATE customers SET loyalty_points = 50 WHERE id = ?", [lanInA.customerId]);
        const before = await profiles(lan);
        await signIn(b, lanEmail, "wrong-password").expect(401);
        // A phone number belongs to one shop, so it cannot find the account from another one.
        await signIn(b, String(before[0]!.phone)).expect(401);
        expect(await profiles(lan)).toEqual(before);

        const answers = await Promise.all([1, 2, 3].map(() => signIn(b, lanEmail.toUpperCase())));
        expect(answers.map(({ status }) => status)).toEqual([200, 200, 200]);
        expect(await profiles(lan)).toEqual([...before,
            { storeId: b.owner.storeId, fullName: `lan-${lan}`, phone: null, status: "active", points: 0 }]);
        const { token, customerId } = answers[0]!.body.DT;
        expect(customerId).not.toBe(lanInA.customerId);
        expect((await request(app).get(at(b, "/profile")).set("Authorization", `Bearer ${token}`).expect(200)).body.DT.customerId)
            .toBe(customerId);
        expect((await signIn(a, lanEmail).expect(200)).body.DT.customerId).toBe(lanInA.customerId);
    });

    it("opens no profile for an account that may not buy", async () => {
        const settled = async (accountId: string, email: string, secret = password) => {
            const before = await profiles(accountId);
            await signIn(b, email, secret).expect(401);
            expect(await profiles(accountId)).toEqual(before);
        };
        // Shop owners and platform staff hold no customer role.
        await settled(adminId, adminEmail, adminPassword);
        await run("UPDATE accounts SET password_hash = ? WHERE id = ?", [passwordHash, a.owner.accountId]);
        const [owner] = await rows<{ email: string }>("SELECT email FROM accounts WHERE id = ?", [a.owner.accountId]);
        await settled(a.owner.accountId, owner!.email);

        await run("UPDATE accounts SET status = 'locked' WHERE id = ?", [lan]);
        await settled(lan, lanEmail);
        await run("UPDATE accounts SET status = 'active' WHERE id = ?", [lan]);
        const lanInB = await joinTestShop(persistence, lan, b.owner.storeId);
        for (const status of ["inactive", "anonymized"]) {
            await run("UPDATE customers SET status = ? WHERE id = ?", [status, lanInB.customerId]);
            await settled(lan, lanEmail);
        }
    });

    it("gives nobody more rights through a shop address", async () => {
        const create = (accountId: string, path: string, body: object) => as(accountId, request(app).post(path)).send(body);
        const { accountId: owner } = a.owner;
        await create(owner, at(a, "/category/create"), { name: `Bàn ${randomUUID()}` }).expect(200);
        await create(owner, at(b, "/category/create"), { name: "Bàn" }).expect(401);
        const role = { code: `R_${randomUUID().slice(0, 8).toUpperCase()}`, name: "Vai trò", permissionCodes: ["catalog.product.read"] };
        await create(owner, at(a, "/role/create"), role).expect(403);
        // Platform staff keep their rights in happyshop only.
        await create(adminId, at(a, "/category/create"), { name: "Bàn" }).expect(401);
        expect(await rows("SELECT id FROM roles WHERE code = ?", [role.code])).toEqual([]);
        const login = { username: adminEmail, password: adminPassword };
        await request(app).post("/api/v1/admin/login").send(login).expect(200);
        await request(app).post(at(a, "/admin/login")).send(login).expect(401);
    });

    it("sends the buyer back to the shop that sold the order", async () => {
        const site = new URL(env.FRONTEND_URL.split(",")[0]!.trim()).origin;
        const back = async (path = "/api/v1/payment-return") =>
            (await request(app).get(path).query({ vnp_TxnRef: "x" }).expect(303)).headers.location!;
        const paidIn = async (path: string, shop: StockedShop) => {
            const orderId = (await as(lan, request(app).post(path)).send({ checkoutKey: randomUUID(), branchId: shop.outlet,
                recipientName: "Lan", recipientPhone: "0900000000", voucherCode: null,
                items: [{ variantId: shop.variant, quantity: 1 }] }).expect(200)).body.DT.orderId;
            const [payment] = await rows<{ id: string }>(`INSERT INTO payments (store_id, order_id, payment_method_id, provider,
                    merchant_reference, amount, status, created_at, updated_at)
                SELECT store_id, id, (SELECT id FROM payment_methods WHERE code = 'VNPAY'), 'vnpay', ?, total_amount, 'pending',
                    statement_timestamp(), statement_timestamp() FROM orders WHERE id = ? RETURNING id`, [randomUUID(), orderId]);
            verified = { kind: "verified", paymentId: serializeEntityId(payment!.id), transactionReference: "x", amount: serializeMoney("100.0000"),
                providerTransactionId: randomUUID(), outcome: "completed", responseCode: "00", transactionStatus: "00", eventKey: randomUUID() };
            return orderId;
        };
        const sold = await paidIn(at(a, "/order/create"), a.shop);
        expect(await back()).toBe(`${site}/s/${a.slug}/payment-status?orderId=${sold}`);
        // The order decides, not the address the browser used.
        expect(await back(at(b, "/payment-return"))).toBe(`${site}/s/${a.slug}/payment-status?orderId=${sold}`);

        await joinTestShop(persistence, lan, happyshop.storeId);
        const own = await paidIn("/api/v1/order/create", await stockTestShop(persistence, happyshop,
            { price: "300.0000", suffix: randomUUID().slice(0, 8).toUpperCase() }));
        expect(await back()).toBe(`${site}/payment-status?orderId=${own}`);
        verified = { ...verified, paymentId: serializeEntityId("9000000000000000000") } as typeof verified;
        expect(await back()).toBe(`${site}/payment-status`);
    });
});
