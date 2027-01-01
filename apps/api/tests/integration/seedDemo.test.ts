import { randomUUID } from "node:crypto";
import type { RequestHandler } from "express";
import { QueryTypes } from "sequelize";
import request from "supertest";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { createV2Sequelize } from "../../src/database/v2/connection.js";
import { demoGoods } from "../../src/database/v2/demo-goods.js";
import { runV2Migrations } from "../../src/database/v2/migrate.js";
import { createSalesV2Persistence } from "../../src/database/v2/models.js";
import { seedV2Database } from "../../src/database/v2/seed.js";
import { seedDemo } from "../../src/database/v2/seed-demo.js";
import type { CatalogMediaProvider } from "../../src/modules/catalog/application/catalog-media-provider.js";
import { SequelizeInventoryAdjustmentV2Repository } from "../../src/modules/inventory-transfer/persistence/inventory-adjustment-v2.repository.js";
import { legacyStoreId } from "../../src/modules/stores/persistence/legacy-store.js";
import { StudioRepository } from "../../src/modules/stores/persistence/studio.repository.js";
import { createApiV2Router } from "../../src/routes/api-v2.js";
import { openTestBuyer, openTestShop, stockTestShop } from "./support/testShop.js";

vi.mock("../../src/middlewares/rateLimit.js", () => {
    const pass: RequestHandler = (_req, _res, next) => next();
    return { rateLimit: () => pass, defaultClientIpKey: () => "test" };
});

// Other suites share happyshop. Give each case a fresh one, including its ownership and outbox.
const fixture = async () => {
    const target = env.V2_MIGRATIONS_TARGET_DATABASE;
    if (!target?.endsWith("_test") || !["localhost", "127.0.0.1", "::1"].includes(env.DATABASE_HOST)
        || env.NODE_ENV !== "test") throw new Error("Requires a local test database.");
    const name = `demo_${randomUUID().replaceAll("-", "")}_test`;
    const admin = createV2Sequelize(target);
    const db = createV2Sequelize(name);
    let created = false;
    onTestFinished(async () => {
        await db.close();
        try { if (created) await admin.query(`DROP DATABASE "${name}"`); }
        finally { await admin.close(); }
    });
    await admin.query(`CREATE DATABASE "${name}" TEMPLATE template0`);
    created = true;
    await runV2Migrations("up", undefined, name);
    await seedV2Database(db, { email: "demo-admin@example.test", password: randomUUID() });
    const persistence = createSalesV2Persistence(db);
    const settings = { NODE_ENV: env.NODE_ENV, DATABASE_HOST: env.DATABASE_HOST, DATABASE_NAME: name,
        V2_MIGRATIONS_TARGET_DATABASE: name, FRONTEND_URL: "http://localhost:4123/" };
    const storeId = await legacyStoreId(persistence);
    const rows = (sql: string, id = storeId) => db.query(sql, { replacements: [id], type: QueryTypes.SELECT });
    const snapshot = (id = storeId) => Promise.all(["branches", "categories", "products", "product_variants",
        "inventories", "inventory_movements", "outbox_events"].map(table => rows(`SELECT * FROM ${table} WHERE store_id = ? ORDER BY id`, id)));
    const claim = async () => new StudioRepository(persistence).claimLegacy(await openTestBuyer(persistence));
    return { persistence, storeId, rows, settings, snapshot, claim, run: () => seedDemo(persistence, settings) };
};

describe.skipIf(process.env.RUN_DATABASE_V2_TESTS !== "true")("HappyShop demo on PostgreSQL", () => {
    it("refuses production, remote hosts, missing or mismatched targets and an unclaimed shop before writing", async () => {
        const { persistence, settings, snapshot, run } = await fixture();
        const before = await snapshot();
        await expect(seedDemo(persistence, { ...settings, NODE_ENV: "production" })).rejects.toThrow(/production/i);
        await expect(seedDemo(persistence, { ...settings, DATABASE_HOST: "remote.invalid" })).rejects.toThrow(/local/i);
        await expect(seedDemo(persistence, { ...settings, V2_MIGRATIONS_TARGET_DATABASE: undefined })).rejects.toThrow(/TARGET_DATABASE/);
        await expect(seedDemo(persistence, { ...settings, V2_MIGRATIONS_TARGET_DATABASE: "wrong_test" })).rejects.toThrow(/TARGET_DATABASE/);
        await expect(run()).rejects.toThrow(/db:claim-store/);
        expect(await snapshot()).toEqual(before);
    }, 60_000);

    it("lists all twelve products, keeps another shop intact and preserves owner edits on reruns", async () => {
        const { claim, run, rows, snapshot, persistence, storeId } = await fixture();
        await claim();
        const other = await openTestShop(persistence);
        await stockTestShop(persistence, other, { suffix: "DEMO", price: "50000" });
        const untouched = await snapshot(other.storeId);
        expect(await run()).toEqual({ created: 12, skipped: 0 });
        // Demo data must not imply that tracking has already started.
        const visits = () => rows("SELECT day, step, hits FROM shop_visits WHERE store_id = ?");
        expect(await visits()).toEqual([]);
        await persistence.sequelize.query("INSERT INTO shop_visits (store_id, day, step, hits) VALUES (?, '2027-01-01', 'visit', 7)",
            { replacements: [storeId] });
        const recorded = await visits();
        const before = await snapshot();
        const [branches, groups, products, variants, inventories, movements, events] = before;
        expect(branches).toHaveLength(2);
        expect(branches).toEqual(Array(2).fill(expect.objectContaining({ pickup_enabled: true })));
        expect(groups).toHaveLength(4);
        expect(products).toHaveLength(12);
        expect(await rows(`SELECT c.name, p.code, count(*)::int AS n FROM categories c
            JOIN industry_profiles p ON p.id = c.catalog_profile_id
            JOIN products g ON g.store_id = c.store_id AND g.category_id = c.id
            WHERE c.store_id = ? GROUP BY c.name, p.code`)).toEqual(expect.arrayContaining(
            ["Áo", "Quần", "Túi xách", "Giày"].map(name => ({ name, code: "fashion", n: 3 }))));
        expect(variants).toHaveLength(41);
        expect(inventories.length).toBeGreaterThan(variants.length);
        expect(movements.length).toBe(inventories.length);
        expect(events).toHaveLength(24);
        const totals = await rows(`SELECT COALESCE(sum(i.stock),0)::int AS n FROM product_variants v
            LEFT JOIN inventories i ON i.store_id = v.store_id AND i.product_variant_id = v.id
            WHERE v.store_id = ? GROUP BY v.id`);
        expect(totals).toEqual(expect.arrayContaining([{ n: 0 }, { n: 1 }]));
        const app = createApp({ apiRouter: createApiV2Router({ persistence, mediaProvider: {} as CatalogMediaProvider }) });
        const { body } = await request(app).get("/api/v1/shops/happyshop/products").expect(200);
        expect(body.data.totalItems).toBe(12);
        expect(body.data.items).toHaveLength(12);
        for (const { name, slug, price, variants } of demoGoods) {
            const prices = variants.map(([, , , override]) => override ?? price);
            const image = { url: `http://localhost:4123/demo-goods/${slug}.svg` };
            expect(body.data.items).toContainEqual(expect.objectContaining({
                name, slug, image, inStock: true,
                minPrice: Math.min(...prices).toFixed(4), maxPrice: Math.max(...prices).toFixed(4),
            }));
            expect(events).toContainEqual(expect.objectContaining({
                event_type: "catalog.product.upserted", payload: expect.objectContaining({ name, images: [image] }),
            }));
        }
        expect(await run()).toEqual({ created: 0, skipped: 12 });
        expect(await visits()).toEqual(recorded);
        expect(await snapshot()).toEqual(before);
        const product = products[0] as { id: string };
        const inventory = inventories[0] as { id: string };
        expect(await persistence.models.get("Product").update({
            name: "Tên chủ shop đặt", slug: "ten-moi", basePrice: "123000", status: "inactive",
        }, { where: { storeId, id: product.id } })).toEqual([1]);
        expect(await persistence.models.get("Inventory").update({ stock: 0 },
            { where: { storeId, id: inventory.id } })).toEqual([1]);
        const edited = await snapshot();
        expect(edited).not.toEqual(before);
        expect(await run()).toEqual({ created: 0, skipped: 12 });
        expect(await snapshot()).toEqual(edited);
        expect(await snapshot(other.storeId)).toEqual(untouched);
    }, 60_000);

    it("rolls back a half-stocked product and finishes only the missing goods after interruption", async () => {
        const { claim, run, rows } = await fixture();
        await claim();
        const repo = SequelizeInventoryAdjustmentV2Repository.prototype;
        const adjust = repo.adjust;
        let calls = 0;
        const fault = vi.spyOn(repo, "adjust").mockImplementation(function (this: typeof repo, scope, input) {
            if (++calls === 10) throw new Error("interrupted");
            return adjust.call(this, scope, input);
        });
        try { await expect(run()).rejects.toThrow("interrupted"); }
        finally { fault.mockRestore(); }
        const saved = (await rows("SELECT id FROM products WHERE store_id = ?")).length;
        expect(saved).toBeGreaterThan(0);
        expect(saved).toBeLessThan(12);
        expect(await run()).toEqual({ created: 12 - saved, skipped: saved });
        expect(await rows("SELECT id FROM products WHERE store_id = ? AND images IS NOT NULL")).toHaveLength(12);
        expect(await rows(`SELECT p.id FROM products p JOIN product_variants v ON v.store_id = p.store_id AND v.product_id = p.id
            JOIN inventories i ON i.store_id = v.store_id AND i.product_variant_id = v.id
            WHERE p.store_id = ? GROUP BY p.id HAVING count(DISTINCT i.branch_id) = 2`)).toHaveLength(12);
    }, 60_000);
});
