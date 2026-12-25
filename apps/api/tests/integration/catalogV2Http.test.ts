import crypto from "node:crypto";
import express from "express";
import request from "supertest";
import { QueryTypes, Sequelize } from "sequelize";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { env } from "../../src/config/env.js";
import { createSalesV2Persistence } from "../../src/database/v2/models.js";
import { runV2Migrations } from "../../src/database/v2/migrate.js";
import { seedV2Database } from "../../src/database/v2/seed.js";
import { createCatalogV2Router } from "../../src/routes/catalog-v2.js";
import { signV2AccessToken } from "../../src/security/v2-access-token.js";
import type { CatalogMediaProvider } from "../../src/modules/catalog/application/catalog-media-provider.js";
import { SequelizeCatalogMediaCleanupV2Repository } from "../../src/modules/catalog/persistence/catalog-media-cleanup-v2.repository.js";
import { HAPPYSHOP, HAPPYSHOP_PROFILE } from "./support/happyshop.js";
import { giveSizes } from "./support/sizeOption.js";

describe.skipIf(process.env.RUN_DATABASE_V2_TESTS !== "true")("Catalog V2 HTTP on PostgreSQL", () => {
    let sequelize: Sequelize;
    let app: express.Express;
    let categoryId: string;
    let productId: string;
    let inactiveProductId: string;
    let variantId: string;
    let adminBearer: string;
    const uploadedIds: string[] = [];
    const deletedIds: string[] = [];
    const mediaProvider: CatalogMediaProvider = {
        upload: async (_file, publicId) => {
            uploadedIds.push(publicId);
            return { kind: "uploaded", asset: { publicId,
                url: `https://res.cloudinary.com/demo/image/upload/${publicId.replace("/", "-")}.jpg` } };
        },
        delete: async (publicId) => { deletedIds.push(publicId); return { kind: "deleted" }; },
    };

    beforeAll(async () => {
        if (!env.V2_MIGRATIONS_TARGET_DATABASE?.endsWith("_test")) throw new Error("Explicit _test database required");
        await runV2Migrations("up");
        sequelize = new Sequelize(env.V2_MIGRATIONS_TARGET_DATABASE, env.DATABASE_USER, env.DATABASE_PASSWORD, {
            host: env.DATABASE_HOST, port: env.DATABASE_PORT, dialect: "postgres", logging: false,
        });
        await sequelize.authenticate();
        const suffix = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
        const adminEmail = `catalog-admin-${suffix}@example.test`;
        await seedV2Database(sequelize, { email: adminEmail, password: "catalog-admin-password-123" });
        const adminId = (await sequelize.query<{ id: string }>("SELECT id FROM accounts WHERE email = ?", {
            replacements: [adminEmail], type: QueryTypes.SELECT,
        }))[0]!.id;
        adminBearer = `Bearer ${signV2AccessToken({ version: 2, accountId: adminId,
            customerId: null, employeeId: null, roleGrants: [{ roleCode: "SUPER_ADMIN", scope: { type: "global" } }] })}`;
        const code = `HTTP_CAT_${suffix.toUpperCase()}`;
        const slug = `http-cat-${suffix}`;
        const productSlug = `http-product-${suffix}`;
        const inactiveSlug = `http-inactive-${suffix}`;
        await sequelize.query(`INSERT INTO categories (store_id, catalog_profile_id, parent_id, code, name, slug, description, created_at, updated_at) VALUES (${HAPPYSHOP}, ${HAPPYSHOP_PROFILE}, NULL, ?, ?, ?, NULL, statement_timestamp(), statement_timestamp())`, {
            replacements: [code, "HTTP category", slug],
        });
        categoryId = (await sequelize.query<{ id: string }>("SELECT id FROM categories WHERE code = ?", {
            replacements: [code], type: QueryTypes.SELECT,
        }))[0]!.id;
        await sequelize.query(`INSERT INTO products (store_id, category_id, name, slug, description, base_price, images, status, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, ?, ?, NULL, ?, NULL, 'active', statement_timestamp(), statement_timestamp()), (${HAPPYSHOP}, ?, ?, ?, NULL, ?, NULL, 'inactive', statement_timestamp(), statement_timestamp())`, {
            replacements: [categoryId, "HTTP product", productSlug, "123.4500", categoryId, "Hidden product", inactiveSlug, "123.4500"],
        });
        const products = await sequelize.query<{ id: string; slug: string }>("SELECT id, slug FROM products WHERE slug IN (?, ?)", {
            replacements: [productSlug, inactiveSlug], type: QueryTypes.SELECT,
        });
        productId = products.find((product) => product.slug === productSlug)!.id;
        inactiveProductId = products.find((product) => product.slug === inactiveSlug)!.id;
        const sku = `HTTP-SKU-${suffix.toUpperCase()}`;
        await sequelize.query(`INSERT INTO product_variants (store_id, product_id, option_key, sku, status, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, ?, ?, 'active', statement_timestamp(), statement_timestamp())`, {
            replacements: [productId, `HTTP SIZE ${suffix}`, sku],
        });
        const variant = (await sequelize.query<{ id: string; storeId: string }>(
            "SELECT id, store_id AS \"storeId\" FROM product_variants WHERE sku = ?", { replacements: [sku], type: QueryTypes.SELECT }))[0]!;
        variantId = variant.id;
        await giveSizes(sequelize, variant.storeId, productId, { [variantId]: `HTTP SIZE ${suffix}` });
        app = express();
        app.use(express.json());
        app.use("/api/v1", createCatalogV2Router({ persistence: createSalesV2Persistence(sequelize), mediaProvider }));
    });
    afterAll(async () => { await sequelize?.close(); });

    it("serves public directories with string IDs and decimal money", async () => {
        const categories = await request(app).get("/api/v1/category/read?page=1&limit=100").expect(200);
        expect(categories.body.DT).toEqual(expect.arrayContaining([expect.objectContaining({ id: expect.any(String) })]));
        expect(categories.body.pagination).toMatchObject({ page: 1, limit: 100 });
        const products = (await request(app).get("/api/v1/products?page=1&limit=60").expect(200)).body.data.items;
        expect(products).toEqual(expect.arrayContaining([expect.objectContaining({ id: productId, minPrice: "123.4500" })]));
        expect(products.some((product: { id: string }) => product.id === inactiveProductId)).toBe(false);
    });

    it("filters the public product list by category with pagination", async () => {
        const { data } = (await request(app).get(`/api/v1/products?categoryId=${categoryId}&page=1&limit=20`).expect(200)).body;
        expect(data).toMatchObject({ page: 1, limit: 20, totalItems: 1, items: [{ id: productId }] });
        await request(app).get("/api/v1/products?categoryId=not-an-id").expect(400);
    });

    it("returns active detail and variants without leaking SKU or inventory", async () => {
        const { data } = (await request(app).get(`/api/v1/products/${productId}`).expect(200)).body;
        expect(data).toMatchObject({ id: productId, category: { id: categoryId }, minPrice: "123.4500", variants: [{ id: variantId }] });
        expect(Object.keys(data.variants[0]).sort()).toEqual(["choices", "id", "inStock", "price"]);
        await request(app).get(`/api/v1/products/${inactiveProductId}`).expect(404);
    });

    it("validates input before database access", async () => {
        await request(app).get("/api/v1/category/read?limit=101").expect(400);
        await request(app).get("/api/v1/products?limit=0").expect(400);
        for (const id of ["not-a-bigint", "9223372036854775808"]) await request(app).get(`/api/v1/products/${id}`).expect(404);
    });

    it("no longer answers the addresses of sizes and of the old product form", async () => {
        const gone: ["get" | "post" | "put" | "delete", string][] = [["get", "size/read"], ["post", "size/create"], ["put", "size/update"],
            ["delete", "size/delete/1"], ["get", "product/read"], ["get", `product-by-category/read?categoryId=${categoryId}`], ["get", `product/${productId}`],
            ["get", `product/${productId}/variants`], ["post", "product/create"], ["put", `product/update/${productId}`], ["delete", "product/delete"],
            ["post", `product/${productId}/variants`], ["put", `product/${productId}/variants/${variantId}`], ["delete", `product/${productId}/variants/${variantId}`]];
        for (const [method, path] of gone) await request(app)[method](`/api/v1/${path}`).set("Authorization", adminBearer).expect(404);
    });

    it("requires a database-backed catalog grant for mutations and rejects hierarchy cycles", async () => {
        await request(app).post("/api/v1/category/create").send({ name: "No auth" }).expect(401);
        const root = await request(app).post("/api/v1/category/create")
            .set("Authorization", adminBearer).send({ name: "HTTP root" }).expect(200);
        const rootId: string = root.body.DT.id;
        const child = await request(app).post("/api/v1/category/create")
            .set("Authorization", adminBearer).send({ name: "HTTP child", parentId: rootId }).expect(200);
        const childId: string = child.body.DT.id;
        expect(typeof rootId).toBe("string");
        await request(app).put(`/api/v1/category/update/${rootId}`).set("Authorization", adminBearer)
            .send({ parentId: childId }).expect(409);
        await request(app).put(`/api/v1/category/update/${childId}`).set("Authorization", adminBearer)
            .send({ parentId: childId }).expect(409);
        await request(app).delete(`/api/v1/category/delete/${rootId}`)
            .set("Authorization", adminBearer).expect(409);
        await request(app).put(`/api/v1/category/update/${childId}`).set("Authorization", adminBearer)
            .send({ name: "Renamed child" }).expect(200);
        await request(app).delete(`/api/v1/category/delete/${childId}`)
            .set("Authorization", adminBearer).expect(200);
        await request(app).delete(`/api/v1/category/delete/${rootId}`)
            .set("Authorization", adminBearer).expect(200);
    });

    it("does not form a cycle when two reparenting requests race", async () => {
        const left = await request(app).post("/api/v1/category/create")
            .set("Authorization", adminBearer).send({ name: "Race left" }).expect(200);
        const right = await request(app).post("/api/v1/category/create")
            .set("Authorization", adminBearer).send({ name: "Race right" }).expect(200);
        const leftId: string = left.body.DT.id;
        const rightId: string = right.body.DT.id;
        const results = await Promise.all([
            request(app).put(`/api/v1/category/update/${leftId}`).set("Authorization", adminBearer)
                .send({ parentId: rightId }),
            request(app).put(`/api/v1/category/update/${rightId}`).set("Authorization", adminBearer)
                .send({ parentId: leftId }),
        ]);
        expect(results.filter((result) => result.status === 200)).toHaveLength(1);
        expect(results.map((result) => result.status).sort()).toEqual([200, 409]);
        const rows = await sequelize.query<{ id: string; parentId: string | null }>(
            "SELECT id, parent_id AS \"parentId\" FROM categories WHERE id IN (?, ?)",
            { replacements: [leftId, rightId], type: QueryTypes.SELECT },
        );
        expect(rows.filter((row) => row.parentId !== null)).toHaveLength(1);
    });

    it("tells the AI service about each change of a product, and about no change that failed", async () => {
        const form = { name: "HTTP metadata", categoryId, status: "active", productKind: "apparel", basePrice: "123.45", attributes: { material: "cotton" },
            options: [{ axis: "size", values: ["M"] }], variants: [{ sku: `EVENT-${productId}`, choices: { size: "M" } }] };
        await request(app).post("/api/v1/catalog/products").send(form).expect(401);
        const save = (method: "post" | "put", path: string, body: object) =>
            request(app)[method](`/api/v1/catalog/products${path}`).set("Authorization", adminBearer).send(body);
        await save("post", "", { ...form, basePrice: 12.5 }).expect(400);
        const { id } = (await save("post", "", form).expect(201)).body.data;
        await save("put", `/${id}`, { ...form, version: "1", basePrice: "999" }).expect(200);
        await save("put", `/${id}`, { ...form, version: "2", categoryId: "9223372036854775807" }).expect(404);
        await save("put", `/${id}`, { ...form, version: "2", status: "inactive" }).expect(200);
        await request(app).get(`/api/v1/products/${id}`).expect(404);
        const events = await sequelize.query<{ type: string; price: string }>(
            "SELECT event_type AS type, payload ->> 'price' AS price FROM outbox_events WHERE aggregate_type = 'product' AND aggregate_id = ? ORDER BY id",
            { replacements: [id], type: QueryTypes.SELECT });
        expect(events.map(({ type, price }) => [type, Number(price)])).toEqual([["catalog.product.upserted", 123.45],
            ["catalog.product.upserted", 999], ["catalog.product.deleted", 123.45]]);
    });

    it("replaces bounded product images and queues old media cleanup safely", async () => {
        const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0xff, 0xd9]);
        await request(app).put(`/api/v1/product/${productId}/images`).attach("images", jpeg, "a.jpg").expect(401);
        await request(app).put(`/api/v1/product/${productId}/images`).set("Authorization", adminBearer)
            .attach("images", Buffer.from("not an image"), "bad.jpg").expect(400);
        expect(uploadedIds).toHaveLength(0);
        await request(app).put(`/api/v1/product/${productId}/images`).set("Authorization", adminBearer)
            .attach("images", jpeg, "a.jpg").expect(200);
        const firstId = uploadedIds[0]!;
        const { images } = (await request(app).get(`/api/v1/products/${productId}`).expect(200)).body.data;
        expect(images).toEqual([{ url: expect.any(String) }]);
        const cleanup = new SequelizeCatalogMediaCleanupV2Repository(createSalesV2Persistence(sequelize));
        await expect(cleanup.isReferenced(firstId)).resolves.toBe(true);
        await request(app).put(`/api/v1/product/${productId}/images`).set("Authorization", adminBearer)
            .attach("images", jpeg, "b.jpg").expect(200);
        await expect(cleanup.isReferenced(firstId)).resolves.toBe(false);
        const secondId = uploadedIds[1]!;
        await expect(cleanup.isReferenced(secondId)).resolves.toBe(true);
        const events = await sequelize.query<{ eventType: string }>(
            "SELECT event_type AS \"eventType\" FROM outbox_events WHERE aggregate_id = ? ORDER BY id",
            { replacements: [firstId], type: QueryTypes.SELECT },
        );
        expect(events.map((event) => event.eventType)).toEqual([
            "catalog.product.media_upload_reserved", "catalog.product.media_cleanup_requested",
        ]);
        await request(app).delete(`/api/v1/product/${productId}/images`).set("Authorization", adminBearer).expect(200);
        await expect(cleanup.isReferenced(secondId)).resolves.toBe(false);
    });

    it("keeps a committed product image when its DB commit acknowledgement is lost", async () => {
        const persistence = createSalesV2Persistence(sequelize);
        const uncertainPersistence = {
            ...persistence,
            inTransaction: async <T,>(work: Parameters<typeof persistence.inTransaction<T>>[0]): Promise<T> => {
                await persistence.inTransaction(work);
                throw new Error("Simulated lost commit acknowledgement");
            },
        };
        const uncertainApp = express();
        uncertainApp.use(express.json());
        uncertainApp.use("/api/v1", createCatalogV2Router({ persistence: uncertainPersistence, mediaProvider }));
        const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0xff, 0xd9]);
        const uploadsBefore = uploadedIds.length;
        const deletionsBefore = deletedIds.length;
        await request(uncertainApp).put(`/api/v1/product/${productId}/images`)
            .set("Authorization", adminBearer).attach("images", jpeg, "uncertain.jpg").expect(503);
        const publicId = uploadedIds[uploadsBefore]!;
        const cleanup = new SequelizeCatalogMediaCleanupV2Repository(persistence);
        await expect(cleanup.isReferenced(publicId)).resolves.toBe(true);
        expect(deletedIds.slice(deletionsBefore)).not.toContain(publicId);
        const reservations = await sequelize.query<{ publishedAt: Date | null }>(
            "SELECT published_at AS \"publishedAt\" FROM outbox_events WHERE event_type = 'catalog.product.media_upload_reserved' AND aggregate_id = ?",
            { replacements: [publicId], type: QueryTypes.SELECT },
        );
        expect(reservations).toHaveLength(1);
        expect(reservations[0]!.publishedAt).not.toBeNull();
        await request(app).delete(`/api/v1/product/${productId}/images`).set("Authorization", adminBearer).expect(200);
    });

    it("rolls back image references and outbox completion on a DB transaction failure", async () => {
        const persistence = createSalesV2Persistence(sequelize);
        const rollbackPersistence = {
            ...persistence,
            inTransaction: async <T,>(work: Parameters<typeof persistence.inTransaction<T>>[0]): Promise<T> =>
                persistence.inTransaction(async (transaction) => {
                    await work(transaction);
                    throw new Error("Simulated transaction failure");
                }),
        };
        const rollbackApp = express();
        rollbackApp.use(express.json());
        rollbackApp.use("/api/v1", createCatalogV2Router({ persistence: rollbackPersistence, mediaProvider }));
        const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0xff, 0xd9]);
        const uploadsBefore = uploadedIds.length;
        await request(rollbackApp).put(`/api/v1/product/${productId}/images`)
            .set("Authorization", adminBearer).attach("images", jpeg, "rollback.jpg").expect(503);
        const publicId = uploadedIds[uploadsBefore]!;
        const cleanup = new SequelizeCatalogMediaCleanupV2Repository(persistence);
        await expect(cleanup.isReferenced(publicId)).resolves.toBe(false);
        const reservations = await sequelize.query<{ publishedAt: Date | null }>(
            "SELECT published_at AS \"publishedAt\" FROM outbox_events WHERE event_type = 'catalog.product.media_upload_reserved' AND aggregate_id = ?",
            { replacements: [publicId], type: QueryTypes.SELECT },
        );
        expect(reservations).toHaveLength(1);
        expect(reservations[0]!.publishedAt).toBeNull();
    });
});
