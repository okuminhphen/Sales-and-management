import { randomUUID } from "node:crypto";
import type { Express, RequestHandler } from "express";
import { QueryTypes } from "sequelize";
import request from "supertest";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { runV2Migrations } from "../../src/database/v2/migrate.js";
import { seedV2Database } from "../../src/database/v2/seed.js";
import type { CatalogMediaProvider } from "../../src/modules/catalog/application/catalog-media-provider.js";
import type { V2AccessContext } from "../../src/modules/identity-access/application/access-context.js";
import { bcryptPasswordHasher } from "../../src/modules/identity-access/application/password-hasher.js";
import { SequelizeV2AccessContextRepository } from "../../src/modules/identity-access/persistence/v2-access-context.repository.js";
import { legacyStoreId } from "../../src/modules/stores/persistence/legacy-store.js";
import { createApiV2Router } from "../../src/routes/api-v2.js";
import { signV2AccessToken } from "../../src/security/v2-access-token.js";
import { buyOverHttp } from "./support/checkout.js";
import { isolatedShopDb } from "./support/isolatedShopDb.js";
import { joinTestShop, openTestBuyer, publishTestShop, stockTestShop } from "./support/testShop.js";

// No Redis for login. Credentials and shop membership are still checked by the API.
vi.mock("../../src/middlewares/rateLimit.js", () => {
    const pass: RequestHandler = (_request, _response, next) => next();
    return { rateLimit: () => pass, defaultClientIpKey: () => "test" };
});

const bearer = (accountId: string) => "Bearer " + signV2AccessToken({ version: 2, accountId, customerId: null, employeeId: null,
    roleGrants: [{ roleCode: "CUSTOMER", scope: { type: "global" } }] });
const jpeg = Buffer.from([255, 216, 255, 1]);
const uploaded = (publicId: string) => ({ kind: "uploaded" as const, asset: {
    publicId, url: "https://res.cloudinary.com/demo/image/upload/" + publicId + ".jpg",
} });

describe.skipIf(process.env.RUN_DATABASE_V2_TESTS !== "true")("Shop HTTP contracts on PostgreSQL", () => {
    let fixture: Awaited<ReturnType<typeof isolatedShopDb>>, app: Express;
    let a: V2AccessContext, b: V2AccessContext, admin: string;
    const upload = vi.fn<CatalogMediaProvider["upload"]>(async (_, id) => uploaded(id));
    const run = (sql: string, ...replacements: string[]) => fixture.db.query(sql, { replacements });
    const accountByEmail = async (email: string) => (await fixture.db.query<{ id: string }>(
        "SELECT id FROM accounts WHERE email = ?", { type: QueryTypes.SELECT, replacements: [email] }))[0]!.id;
    const office = (method: "get" | "put" | "post", path: string, shop = a) =>
        request(app)[method](`/api/v1/stores/${shop.storeId}${path}`).set("Authorization", bearer(shop.accountId));
    const read = async (shop = a) => (await office("get", "/storefront", shop).expect(200)).body.data;
    const command = (path: string, body: object, key: string = randomUUID()) =>
        office(path === "/draft" ? "put" : "post", "/storefront" + path).set("Idempotency-Key", key).send(body);
    const photo = (key: string, shop = a) =>
        office("post", "/storefront/assets", shop).set("Idempotency-Key", key).attach("image", jpeg, "a.jpg");
    const stock = (shop = a) => stockTestShop(fixture.persistence, shop, { price: "120000", suffix: "TEST" });

    beforeAll(async () => { await runV2Migrations("up"); }, 60_000);
    beforeEach(async () => {
        fixture = await isolatedShopDb();
        const { db, persistence } = fixture;
        const email = randomUUID() + "@example.test";
        await seedV2Database(db, { email, password: randomUUID() });
        admin = await accountByEmail(email);
        const studio = env.V2_STORE_STUDIO_ENABLED;
        try {
            env.V2_STORE_STUDIO_ENABLED = true;
            app = createApp({ apiRouter: createApiV2Router({ persistence, mediaProvider: { upload, delete: async () => ({ kind: "deleted" }) } }) });
        } finally { env.V2_STORE_STUDIO_ENABLED = studio; }
        const legacy = await legacyStoreId(persistence);
        const open = async () => {
            const buyer = await openTestBuyer(persistence);
            await joinTestShop(persistence, buyer, legacy);
            const body = { name: "Nếp", slug: "shop-" + randomUUID(), industryCode: "furniture" };
            const created = await request(app).post("/api/v1/stores").set("Authorization", bearer(buyer))
                .set("Idempotency-Key", randomUUID()).send(body).expect(201);
            return (await new SequelizeV2AccessContextRepository(persistence).findActiveByAccountId(buyer, created.body.data.storeId))!;
        };
        a = await open();
        b = await open();
    }, 30_000);
    afterEach(async () => {
        upload.mockClear();
        await fixture?.rollback();
    });

    it("hides an unpublished shop without customers, including its pickup directory", async () => {
        await stock();
        const root = "/api/v1/shops/" + (await read()).slug;
        for (const path of ["", "/branch/pickup/read"]) {
            expect((await request(app).get(root + path).expect(404)).body.error.code).toBe("STORE_NOT_FOUND");
        }
        const live = await publishTestShop(fixture.persistence, b.storeId);
        expect((await request(app).get("/api/v1/shops/" + live).expect(200)).body.data.open).toBe(true);
    });

    it.each(["unpublish", "suspend"])("keeps orders and pickup available only to returning customers after %s", async action => {
        const { persistence, db } = fixture;
        const mine = await stock(), other = await stock(b);
        const { slug, version, draftRevisionId } = await read();
        const published = await command("/publish", { expectedVersion: version, revisionId: draftRevisionId }).expect(200);
        const root = "/api/v1/shops/" + slug, second = "/api/v1/shops/" + await publishTestShop(persistence, b.storeId);
        const password = randomUUID(), buyer = await openTestBuyer(persistence, await bcryptPasswordHasher.hash(password));
        const [user] = await db.query<{ email: string }>("SELECT email FROM accounts WHERE id = ?", { type: QueryTypes.SELECT, replacements: [buyer] });
        const customer = await joinTestShop(persistence, buyer, a.storeId);
        await joinTestShop(persistence, buyer, b.storeId);
        const order = await buyOverHttp((path, body) => request(app).post(root + path).set("Authorization", bearer(buyer)).send(body),
            { branchId: mine.outlet, items: [{ variantId: mine.variant, quantity: 1 }] });
        expect(order.status).toBe(200);
        const id = order.body.data.id;
        const stranger = await openTestBuyer(persistence);
        await joinTestShop(persistence, stranger, a.storeId);
        if (action === "unpublish") await command("/unpublish", { expectedVersion: published.body.data.version }).expect(200);
        else await request(app).post(`/api/v1/platform/stores/${a.storeId}/suspend`).set("Authorization", bearer(admin))
            .set("Idempotency-Key", randomUUID()).send({ reason: "policy" }).expect(200);

        expect((await request(app).get(root).expect(200)).body.data).toMatchObject({ open: false, page: null, storeId: a.storeId });
        await request(app).get(root + "/products").expect(404);
        const login = await request(app).post(root + "/login").send({ emailOrPhone: user!.email, password }).expect(200);
        const get = (path: string) => request(app).get(root + path).set("Authorization", "Bearer " + login.body.DT.token);
        expect((await get("/order/read/" + customer.customerId).expect(200)).body.DT).toMatchObject([{ id }]);
        expect((await get("/order/" + id).expect(200)).body.DT).toMatchObject({ id, branchId: mine.outlet });
        await request(app).get(second + "/order/" + id).set("Authorization", bearer(buyer)).expect(404);
        await request(app).get(root + "/order/" + id).set("Authorization", bearer(stranger)).expect(404);
        const pickup = "/branch/pickup/read";
        const directory = await get(pickup).expect(200).expect("Cache-Control", "private, no-store");
        expect(directory.body.DT).toMatchObject([{ id: mine.outlet, name: "Quầy", address: "1 Lê Lợi" }]);
        expect((await request(app).get(second + pickup).expect(200)).body.DT).toMatchObject([{ id: other.outlet }]);
        await request(app).get(root + pickup).expect(401);
        await request(app).get(root + pickup).set("Authorization", bearer(b.accountId)).expect(401);
        await request(app).get(root + pickup).set("Authorization", bearer(a.accountId)).expect(401);
    }, 15_000);

    it("round trips a draft with a real image reference, keeping preview URLs out of config", async () => {
        const image = (await photo("same").expect(201)).body.data;
        const foreign = (await photo("same", b).expect(201)).body.data;
        const start = await read(), key = randomUUID();
        const save = (imageAssetId: string) => command("/draft", { expectedVersion: start.version, config: { ...start.config,
            home: [{ type: "hero", title: "Góc nhà", style: "photo", imageAssetId }] } }, key);
        expect((await save(foreign.id).expect(400)).body.error.code).toBe("INVALID_INPUT");
        await save(image.id).expect(200);
        const { version, config, draftRevisionId } = await read();
        expect(config).not.toHaveProperty("images");
        expect(config.home[0].imageAssetId).toBe(image.id);
        const preview = await office("get", `/storefront/revisions/${draftRevisionId}/preview`).expect(200);
        expect(preview.body.data.page.images).toEqual({ [image.id]: image.url });
        await command("/draft", { expectedVersion: version, config }).expect(200);
        expect((await read()).config).toEqual(config);
    });

    it("accepts the same create key once verification succeeds, then replays only that success", async () => {
        const { persistence } = fixture;
        const buyer = await openTestBuyer(persistence);
        await joinTestShop(persistence, buyer, await legacyStoreId(persistence));
        const key = randomUUID(), slug = "shop-" + randomUUID();
        const create = () => request(app).post("/api/v1/stores").set("Authorization", bearer(buyer))
            .set("Idempotency-Key", key).send({ name: "Quầy mới", industryCode: "general", slug });
        await run("UPDATE accounts SET email_verified_at = NULL WHERE id = ?", buyer);
        expect((await create().expect(403)).body.error.code).toBe("VERIFIED_ACCOUNT_REQUIRED");
        await run("UPDATE accounts SET email_verified_at = now() WHERE id = ?", buyer);
        const created = await create().expect(201);
        expect((await create().expect(201)).body).toEqual(created.body);
    });

    it("retries NOT_READY with the same key after stocking the correct shop", async () => {
        const { version, draftRevisionId } = await read(), key = randomUUID();
        const publish = () => command("/publish", { expectedVersion: version, revisionId: draftRevisionId }, key);
        await stock(b);
        expect((await publish().expect(409)).body.error.code).toBe("NOT_READY");
        await stock();
        const published = await publish().expect(200);
        expect((await publish().expect(200)).body).toEqual(published.body);
        expect((await read(b)).liveRevisionId).toBeNull();
    });

    it("reserves a new upload after PHOTO_EXPIRED and replays it without a third upload", async () => {
        const key = randomUUID();
        upload.mockImplementationOnce(async (_, id) => {
            await run(`UPDATE outbox_events SET created_at = statement_timestamp() - interval '6 minutes'
                WHERE store_id = ? AND aggregate_id = ? AND event_type = 'catalog.shop.media_upload_reserved'`, a.storeId, id);
            return uploaded(id);
        });
        expect((await photo(key).expect(409)).body.error.code).toBe("PHOTO_EXPIRED");
        const retry = await photo(key).expect(201);
        expect((await photo(key).expect(201)).body).toEqual(retry.body);
        expect(upload).toHaveBeenCalledTimes(2);
        expect(upload.mock.calls[0]![1]).not.toBe(upload.mock.calls[1]![1]);
        expect((await office("get", "/storefront/assets").expect(200)).body.data).toEqual([retry.body.data]);
    });

    it("keeps the editor version across image replacement and preserves the image on description save", async () => {
        const categoryId = (await office("get", "/category/read").expect(200)).body.DT[0].id;
        const body = { name: "Ghế gỗ", categoryId, status: "active", productKind: "chair", basePrice: "120000",
            attributes: { room: "dining_room", material: "solid_wood", widthCm: 40, depthCm: 45, heightCm: 80 },
            options: [], variants: [{ sku: "GHE-1", choices: {} }] };
        const product = (await office("post", "/catalog/products").send(body).expect(201)).body.data.id;
        const path = "/catalog/products/" + product;
        const open = async () => (await office("get", path).expect(200)).body.data;
        const replace = (shop = a) => office("put", `/product/${product}/images`, shop).attach("images", jpeg, "new.jpg");
        await replace(b).expect(404);
        await replace().expect(200);
        const { version, images } = await open();
        expect(images).toHaveLength(1);
        await replace().expect(200);
        const fresh = await open();
        expect(fresh.version).toBe(version);
        expect(fresh.images).toHaveLength(1);
        expect(fresh.images).not.toEqual(images);
        const description = "Mô tả sau khi thay ảnh";
        const saved = await office("put", path).send({ ...body, version, description }).expect(200);
        expect(saved.body.data).toMatchObject({ description, version: String(Number(version) + 1), images: fresh.images });
    });

    it("reports the second admin page for categories, banners and vouchers", async () => {
        await run(`INSERT INTO categories (store_id, catalog_profile_id, code, name, slug, created_at, updated_at)
            SELECT s.id, s.industry_profile_id, 'CAT-' || n, 'Nhóm ' || n, 'nhom-' || n, now(), now()
            FROM stores s CROSS JOIN generate_series(1, 21) n WHERE s.id = ?`, a.storeId);
        await run(`INSERT INTO banners (store_id, name, image, status, created_at, updated_at)
            SELECT ?, 'Ảnh ' || n, json_build_object('url', 'https://example.test/' || n), 'active', now(), now()
            FROM generate_series(1, 21) n`, a.storeId);
        await run(`INSERT INTO vouchers (store_id, code, discount_type, discount_value, min_order_amount, applies_to_channel,
            branch_scope, usage_limit, starts_at, ends_at, status, created_at, updated_at)
            SELECT ?, 'SALE-' || n, 'percent', 10, 0, 'online', 'all', 10, now() - interval '1 day',
                now() + interval '1 day', 'active', now(), now() FROM generate_series(1, 101) n`, a.storeId);
        const list = async (path: string, shop = a) => (await office("get", path, shop).expect(200)).body;
        // A furniture shop also has two starter categories.
        for (const [path, totalItems] of [["/category/read", 23], ["/banner/read", 21]] as const) {
            const first = await list(path), last = await list(path + "?page=2");
            expect(first.pagination).toEqual({ page: 1, limit: 20, totalPages: 2, totalItems });
            expect(first.DT).toHaveLength(20);
            expect(last.DT).toHaveLength(totalItems - 20);
            expect(new Set([...first.DT, ...last.DT].map(row => row.id)).size).toBe(totalItems);
            expect((await list(path, b)).DT).toHaveLength(totalItems - 21);
        }
        const { vouchers, pagination } = (await list("/vouchers?page=2")).data;
        expect(pagination).toEqual({ page: 2, limit: 20, total: 101, totalPages: 6 });
        expect(vouchers).toHaveLength(20);
        expect((await list("/vouchers", b)).data.vouchers).toEqual([]);
    });
});
