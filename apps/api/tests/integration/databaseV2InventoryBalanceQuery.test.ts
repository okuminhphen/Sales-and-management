import { insertedId } from "../../src/database/v2/inserted-id.js";
import { randomUUID } from "node:crypto";
import { QueryTypes, Sequelize } from "sequelize";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { env } from "../../src/config/env.js";
import { createSalesV2Persistence } from "../../src/database/v2/models.js";
import { runV2Migrations } from "../../src/database/v2/migrate.js";
import { InventoryBalanceV2Service } from "../../src/modules/inventory-transfer/application/inventory-balance-v2.service.js";
import { SequelizeInventoryBalanceV2Repository } from "../../src/modules/inventory-transfer/persistence/inventory-balance-v2.repository.js";
import { createStoreScopeResolver } from "../../src/modules/stores/persistence/legacy-store.js";
import { HAPPYSHOP, HAPPYSHOP_PROFILE } from "./support/happyshop.js";

describe.skipIf(process.env.RUN_DATABASE_V2_TESTS !== "true")("Database V2 inventory balance query on PostgreSQL", () => {
    let sequelize: Sequelize;

    beforeAll(async () => {
        if (!env.V2_MIGRATIONS_TARGET_DATABASE?.endsWith("_test")) throw Error("An explicit _test database is required.");
        await runV2Migrations("up");
        sequelize = new Sequelize(env.V2_MIGRATIONS_TARGET_DATABASE, env.DATABASE_USER, env.DATABASE_PASSWORD, {
            host: env.DATABASE_HOST, port: env.DATABASE_PORT, dialect: "postgres", logging: false,
        });
        await sequelize.authenticate();
    });

    afterAll(async () => { await sequelize?.close(); });

    it("subtracts only active holds, including expired-but-unreleased holds", async () => {
        const suffix = randomUUID().replace(/-/g, "").slice(0, 12);
        const insert = async (sql: string, replacements: unknown[]): Promise<string> => {
            const id = insertedId(await sequelize.query(sql + " RETURNING id", { replacements, type: QueryTypes.INSERT }));
            return String(id);
        };
        const accountId = await insert("INSERT INTO accounts (email, status, created_at, updated_at) VALUES (?, 'active', statement_timestamp(), statement_timestamp())", [`balance-${suffix}@example.invalid`]);
        const branchId = await insert(`INSERT INTO branches (store_id, code, name, address, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, 'Balance', 'Test', statement_timestamp(), statement_timestamp())`, [`BAL-${suffix.toUpperCase()}`]);
        const categoryId = await insert(`INSERT INTO categories (store_id, catalog_profile_id, code, name, slug, created_at, updated_at) VALUES (${HAPPYSHOP}, ${HAPPYSHOP_PROFILE}, ?, 'Balance', ?, statement_timestamp(), statement_timestamp())`, [`BALCAT-${suffix.toUpperCase()}`, `balcat-${suffix}`]);
        const productId = await insert(`INSERT INTO products (store_id, category_id, name, slug, base_price, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, 'Balance', ?, '100.0000', statement_timestamp(), statement_timestamp())`, [categoryId, `balance-${suffix}`]);
        const sizeId = await insert("INSERT INTO sizes (name, created_at, updated_at) VALUES (?, statement_timestamp(), statement_timestamp())", [`BALSIZE-${suffix.toUpperCase()}`]);
        const variantId = await insert(`INSERT INTO product_variants (store_id, product_id, option_key, sku, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, ?, ?, statement_timestamp(), statement_timestamp())`, [productId, sizeId, `BALSKU-${suffix.toUpperCase()}`]);
        const inventoryId = await insert(`INSERT INTO inventories (store_id, branch_id, product_variant_id, stock, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, ?, 5, statement_timestamp(), statement_timestamp())`, [branchId, variantId]);
        const orderId = await insert(`INSERT INTO orders (store_id, code, checkout_key, fulfillment_branch_id, created_by_account_id, channel, fulfillment_type, subtotal_amount, total_amount, placed_at, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, ?, ?, ?, 'in_store', 'carry_out', '100.0000', '100.0000', statement_timestamp(), statement_timestamp(), statement_timestamp())`, [`BALORD-${suffix.toUpperCase()}`, `balcheckout-${suffix}`, branchId, accountId]);
        const orderItemId = await insert(`INSERT INTO order_items (store_id, order_id, product_variant_id, sku_snapshot, product_name_snapshot, options_snapshot, unit_price, quantity, line_total, created_at) VALUES (${HAPPYSHOP}, ?, ?, 'SKU', 'Product', '[{"code":"size","label":"Cỡ","value":"M"}]', '100.0000', 1, '100.0000', statement_timestamp())`, [orderId, variantId]);
        const hold = async (quantity: number, status: string, key: string, expiresAt: string | null) => insert(
            `INSERT INTO inventory_reservations (store_id, inventory_id, order_item_id, quantity, status, expires_at, released_at, idempotency_key, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, ?, ?, ?, ?, CASE WHEN ? = 'released' THEN statement_timestamp() END, ?, statement_timestamp(), statement_timestamp())`,
            [inventoryId, orderItemId, quantity, status, expiresAt, status, key],
        );
        await hold(2, "active", `active-${suffix}`, "2020-01-01 00:00:00");
        await hold(1, "released", `released-${suffix}`, null);
        const service = new InventoryBalanceV2Service({ repository: new SequelizeInventoryBalanceV2Repository(createSalesV2Persistence(sequelize)) });
        const shop = await createStoreScopeResolver(createSalesV2Persistence(sequelize))({});
        expect(await service.get(shop, branchId, variantId)).toEqual({
            kind: "balance", balance: { branchId, productVariantId: variantId, stock: 5, reserved: 2, available: 3 },
        });
        expect(await service.get(shop, branchId, "999999999999999999")).toEqual({ kind: "inventory_not_found" });
    });
});
