import { randomUUID } from "node:crypto";
import express from "express";
import { QueryTypes, type Sequelize } from "sequelize";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { env } from "../../src/config/env.js";
import { createV2Sequelize } from "../../src/database/v2/connection.js";
import { runV2Migrations } from "../../src/database/v2/migrate.js";
import { createSalesV2Persistence } from "../../src/database/v2/models.js";
import type { V2Persistence } from "../../src/database/v2/persistence.js";
import { seedV2Database } from "../../src/database/v2/seed.js";
import type { V2AccessContext } from "../../src/modules/identity-access/application/access-context.js";
import { SequelizeV2AccessContextRepository } from "../../src/modules/identity-access/persistence/v2-access-context.repository.js";
import { CatalogBannerAdminQueryV2Service } from "../../src/modules/catalog/application/catalog-banner-admin-query-v2.service.js";
import { CatalogBannerCommandV2Service } from "../../src/modules/catalog/application/catalog-banner-command-v2.service.js";
import { CatalogBannerQueryV2Service } from "../../src/modules/catalog/application/catalog-banner-query-v2.service.js";
import { CatalogCategoryCommandV2Service } from "../../src/modules/catalog/application/catalog-category-command-v2.service.js";
import { CatalogCategoryQueryV2Service } from "../../src/modules/catalog/application/catalog-category-query-v2.service.js";
import type { ProductWrite, ShopListQuery } from "../../src/modules/catalog/application/store-product.contract.js";
import type { CatalogMediaProvider } from "../../src/modules/catalog/application/catalog-media-provider.js";
import { CatalogProductMediaV2Service } from "../../src/modules/catalog/application/catalog-product-media-v2.service.js";
import { SequelizeCatalogBannerCommandV2Repository } from "../../src/modules/catalog/persistence/catalog-banner-command-v2.repository.js";
import { SequelizeCatalogBannerV2Repository } from "../../src/modules/catalog/persistence/catalog-banner-query-v2.repository.js";
import { SequelizeCatalogCategoryCommandV2Repository } from "../../src/modules/catalog/persistence/catalog-category-command-v2.repository.js";
import { SequelizeCatalogCategoryV2Repository } from "../../src/modules/catalog/persistence/catalog-category-query-v2.repository.js";
import { SequelizeCatalogProductMediaV2Repository } from "../../src/modules/catalog/persistence/catalog-product-media-v2.repository.js";
import { ShopProductsRepository } from "../../src/modules/catalog/persistence/shop-products.repository.js";
import { StoreProductRepository } from "../../src/modules/catalog/persistence/store-product.repository.js";
import { createCatalogCommerceV2Router } from "../../src/routes/catalog-commerce-v2.js";
import { createCatalogV2Router } from "../../src/routes/catalog-v2.js";
import { signV2AccessToken } from "../../src/security/v2-access-token.js";
import { makeTestProduct, openTestShop } from "./support/testShop.js";

const jpeg = { mimetype: "image/jpeg", buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]),
    originalname: "a.jpg", size: 8 };
type ShopCatalog = { category: string; product: string; variant: string; banner: string };

describe.skipIf(process.env.RUN_DATABASE_V2_TESTS !== "true")("Catalog of two shops on PostgreSQL", () => {
    let db: Sequelize;
    let persistence: V2Persistence;
    let app: express.Express;
    let platformAdmin: string;
    let happyshop: V2AccessContext;
    let a: V2AccessContext, b: V2AccessContext;
    let inA: ShopCatalog, inB: ShopCatalog;
    const sku = `SKU-${randomUUID().slice(0, 8)}`;
    const deleted: string[] = [];
    const mediaProvider: CatalogMediaProvider = {
        upload: async (_file, publicId) => ({ kind: "uploaded", asset: { publicId,
            url: `https://res.cloudinary.com/demo/image/upload/${publicId.replace("/", "-")}.jpg` } }),
        delete: async (publicId) => { deleted.push(publicId); return { kind: "deleted" }; },
    };

    let categories: CatalogCategoryQueryV2Service, banners: CatalogBannerQueryV2Service;
    let office: StoreProductRepository, products: ShopProductsRepository;
    let allBanners: CatalogBannerAdminQueryV2Service;
    let editCategory: CatalogCategoryCommandV2Service, editBanner: CatalogBannerCommandV2Service;
    let editImages: CatalogProductMediaV2Service;

    const rows = <T extends object>(sql: string, replacements: unknown[] = []) =>
        db.query<T>(sql, { type: QueryTypes.SELECT, replacements });
    const idOf = (result: object): string => {
        if ("id" in result) return String(result.id);
        if ("bannerId" in result) return String(result.bannerId);
        throw new Error(`Fixture failed: ${JSON.stringify(result)}`);
    };
    /** The same names and SKU in every shop, written through the real commands. */
    const fill = async (owner: V2AccessContext): Promise<ShopCatalog> => {
        const category = idOf(await editCategory.create(owner, { name: "Sofa" }));
        const { product, variant } = await makeTestProduct(persistence, owner, { name: "Sofa vải", price: "100.0000", categoryId: category, sku });
        const banner = idOf(await editBanner.create(owner, { name: "Khai trương", status: "active" }));
        return { category, product, variant, banner };
    };
    const all: ShopListQuery = { page: 1, limit: 20, sort: "newest", inStock: false, filters: [] };
    /** The whole form of one product, the way the product page sends it. */
    const form = (categoryId: string, extra: Partial<ProductWrite> = {}): ProductWrite => ({ name: "x", description: null, categoryId, status: "active",
        version: "1", spec: { productKind: "chair", attributes: {}, basePrice: "1", options: [], variants: [{ sku: "x", choices: {} }] }, ...extra });
    const missingProduct = { status: 404, code: "PRODUCT_NOT_FOUND" };
    /** What every shop of this file starts with. */
    const starters = [{ slug: "sofa" }, { slug: "ban-ghe" }];
    /** Every catalog row and event of one shop, to prove that a rejected command changed nothing. */
    const snapshot = (storeId: string) => Promise.all(["categories", "products", "product_variants", "banners", "outbox_events"]
        .map((table) => rows(`SELECT * FROM ${table} WHERE store_id = ? ORDER BY id`, [storeId])));

    beforeAll(async () => {
        const target = env.V2_MIGRATIONS_TARGET_DATABASE;
        if (!target?.endsWith("_test")) throw new Error("Requires an isolated test database.");
        await runV2Migrations("up");
        db = createV2Sequelize(target);
        persistence = createSalesV2Persistence(db);
        const email = `scope-admin-${randomUUID()}@example.test`;
        await seedV2Database(db, { email, password: "scope-admin-password-123" });
        const [admin] = await rows<{ id: string }>("SELECT id FROM accounts WHERE email = ?", [email]);
        happyshop = (await new SequelizeV2AccessContextRepository(persistence).findActiveByAccountId(admin!.id))!;
        platformAdmin = `Bearer ${signV2AccessToken({ version: 2, accountId: admin!.id, customerId: null,
            employeeId: null, roleGrants: [{ roleCode: "SUPER_ADMIN", scope: { type: "global" } }] })}`;

        categories = new CatalogCategoryQueryV2Service({ repository: new SequelizeCatalogCategoryV2Repository(persistence) });
        office = new StoreProductRepository(persistence);
        products = new ShopProductsRepository(persistence);
        banners = new CatalogBannerQueryV2Service({ repository: new SequelizeCatalogBannerV2Repository(persistence) });
        allBanners = new CatalogBannerAdminQueryV2Service({ repository: new SequelizeCatalogBannerV2Repository(persistence) });
        editCategory = new CatalogCategoryCommandV2Service({ repository: new SequelizeCatalogCategoryCommandV2Repository(persistence) });
        editImages = new CatalogProductMediaV2Service({ repository: new SequelizeCatalogProductMediaV2Repository(persistence), mediaProvider });
        editBanner = new CatalogBannerCommandV2Service({ repository: new SequelizeCatalogBannerCommandV2Repository(persistence),
            mediaProvider, cleanupLog: { recordFailedCleanup: () => undefined } });
        app = express();
        app.use(express.json());
        app.use("/api/v1", createCatalogV2Router({ persistence, mediaProvider }));
        app.use("/api/v1", createCatalogCommerceV2Router({ persistence, mediaProvider }));

        a = await openTestShop(persistence);
        b = await openTestShop(persistence);
        inA = await fill(a);
        inB = await fill(b);
    }, 60_000);
    afterAll(async () => db?.close());

    it("writes the whole catalog and its events into the shop of the caller", async () => {
        for (const [shop, ids] of [[a, inA], [b, inB]] as const) {
            const [categoryRows, productRows, variantRows, bannerRows, events] = await snapshot(shop.storeId);
            expect(categoryRows).toMatchObject([...starters, { id: ids.category }]);
            expect(productRows).toEqual([expect.objectContaining({ id: ids.product })]);
            expect(variantRows).toEqual([expect.objectContaining({ id: ids.variant, sku })]);
            expect(bannerRows).toEqual([expect.objectContaining({ id: ids.banner })]);
            expect(events!.filter((event) => "aggregate_type" in event && event.aggregate_type === "product"))
                .toEqual([expect.objectContaining({ aggregate_id: ids.product, event_type: "catalog.product.upserted" })]);
        }
    });

    it("lists and counts only the asked shop", async () => {
        const one = { totalItems: 1, totalPages: 1 };
        expect(await categories.list(a)).toMatchObject({ page: { totalItems: 3, totalPages: 1, categories: [...starters, { id: inA.category }] } });
        expect(await products.list(a, all)).toMatchObject({ totalItems: 1, items: [{ id: inA.product }] });
        expect(await office.list(a, { page: 1, limit: 20 })).toMatchObject({ totalItems: 1, items: [{ id: inA.product }] });
        expect(await banners.list(a)).toMatchObject({ page: { ...one, banners: [{ id: inA.banner }] } });
        expect(await allBanners.list(a)).toMatchObject({ page: { ...one, banners: [{ id: inA.banner }] } });
        expect(await products.list(a, { ...all, categoryId: inB.category })).toMatchObject({ totalItems: 0, items: [] });
        expect(await office.list(a, { page: 1, limit: 20, categoryId: inB.category })).toMatchObject({ totalItems: 0, items: [] });
    });

    it("answers a product of another shop like a missing one", async () => {
        for (const reader of [products, office]) {
            expect(await reader.read(a, inA.product)).toMatchObject({ id: inA.product, variants: [{ id: inA.variant }] });
            await expect(reader.read(a, inB.product)).rejects.toMatchObject(missingProduct);
        }
    });

    it("rejects every command on a row of another shop and changes nothing there", async () => {
        const before = await snapshot(b.storeId);
        const missing = (kind: string) => ({ kind });
        expect(await editCategory.update(a, inB.category, { name: "x" })).toEqual(missing("category_not_found"));
        expect(await editCategory.remove(a, inB.category)).toEqual(missing("category_not_found"));
        await expect(office.save(a, form(inA.category), inB.product)).rejects.toMatchObject(missingProduct);
        expect(await editImages.replace(a, inB.product, [jpeg])).toEqual(missing("product_not_found"));
        expect(await editImages.clear(a, inB.product)).toEqual(missing("product_not_found"));
        expect(await editBanner.update(a, inB.banner, { name: "x" })).toEqual(missing("banner_not_found"));
        expect(await editBanner.uploadImage(a, inB.banner, jpeg)).toEqual(missing("banner_not_found"));
        expect(await editBanner.delete(a, inB.banner)).toEqual(missing("banner_not_found"));
        expect(await snapshot(b.storeId)).toEqual(before);
    });

    it("rejects a category of another shop as parent or as the category of a product", async () => {
        const before = await snapshot(a.storeId);
        expect(await editCategory.create(a, { name: "x", parentId: inB.category })).toEqual({ kind: "parent_not_found" });
        expect(await editCategory.update(a, inA.category, { parentId: inB.category })).toEqual({ kind: "parent_not_found" });
        const missing = { status: 404, code: "CATEGORY_NOT_FOUND" };
        await expect(office.profileOf(a, inB.category)).rejects.toMatchObject(missing);
        await expect(office.save(a, form(inB.category))).rejects.toMatchObject(missing);
        await expect(office.save(a, form(inB.category), inA.product)).rejects.toMatchObject(missing);
        expect(await snapshot(a.storeId)).toEqual(before);
    });

    it("keeps image upload and cleanup jobs in the shop that owns the image", async () => {
        const jobs = (storeId: string) => rows<{ type: string; done: boolean }>(`SELECT event_type AS type,
            published_at IS NOT NULL AS done FROM outbox_events
            WHERE store_id = ? AND aggregate_type IN ('product_media', 'banner_media') ORDER BY id`, [storeId]);
        expect(await editImages.replace(b, inB.product, [jpeg])).toEqual({ kind: "updated" });
        expect(await editImages.clear(b, inB.product)).toEqual({ kind: "updated" });
        expect(await editBanner.uploadImage(b, inB.banner, jpeg)).toEqual({ kind: "image_uploaded" });
        expect(await editBanner.uploadImage(b, inB.banner, jpeg)).toEqual({ kind: "image_uploaded" });
        expect(await jobs(b.storeId)).toEqual([
            { type: "catalog.product.media_upload_reserved", done: true },
            { type: "catalog.product.media_cleanup_requested", done: false },
            { type: "catalog.banner.media_upload_reserved", done: true },
            { type: "catalog.banner.media_upload_reserved", done: true },
            { type: "catalog.banner.media_cleanup_requested", done: false },
        ]);
    });

    it("serves only happyshop on the routes that name no shop", async () => {
        const inHappyshop = await fill(happyshop);
        const total = async (table: string) => Number((await rows<{ n: string }>(
            `SELECT COUNT(*) AS n FROM ${table} WHERE store_id = ?`, [happyshop.storeId]))[0]!.n);
        const list = async (path: string) => (await request(app).get(`/api/v1/${path}`)
            .set("Authorization", platformAdmin).expect(200)).body;

        expect((await list("category/read")).pagination.totalItems).toBe(await total("categories"));
        expect((await list("banner/read")).pagination.totalItems).toBe(await total("banners"));
        expect((await list("products?limit=1")).data.items).toEqual([expect.objectContaining({ id: inHappyshop.product })]);
        expect((await list("catalog/products?limit=1")).data.items).toEqual([expect.objectContaining({ id: inHappyshop.product })]);
        expect((await list("banner/read/active?limit=1")).DT).toEqual([expect.objectContaining({ id: inHappyshop.banner })]);
        await request(app).get(`/api/v1/products?categoryId=${inB.category}`).expect(404);
        expect((await list(`products/${inHappyshop.product}`)).data.variants).toEqual([expect.objectContaining({ id: inHappyshop.variant })]);

        const before = await snapshot(b.storeId);
        await request(app).get(`/api/v1/products/${inB.product}`).expect(404);
        await request(app).get(`/api/v1/catalog/products/${inB.product}`).set("Authorization", platformAdmin).expect(404);
        const admin = (method: "put" | "delete", path: string) =>
            request(app)[method](`/api/v1/${path}`).set("Authorization", platformAdmin);
        await admin("put", `category/update/${inB.category}`).send({ name: "x" }).expect(404);
        await admin("delete", `category/delete/${inB.category}`).expect(404);
        await admin("delete", `product/${inB.product}/images`).expect(404);
        await admin("put", `banner/update/${inB.banner}`).send({ name: "x" }).expect(404);
        await admin("delete", `banner/delete/${inB.banner}`).expect(404);
        expect(await snapshot(b.storeId)).toEqual(before);
    });
});
