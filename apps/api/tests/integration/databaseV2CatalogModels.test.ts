import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Sequelize } from "sequelize";
import { env } from "../../src/config/env.js";
import { createV2ModelRegistry } from "../../src/database/v2/persistence.js";
import { runV2Migrations } from "../../src/database/v2/migrate.js";
import { createCatalogPersistenceModule } from "../../src/modules/catalog/persistence/catalog.models.js";

const runDatabaseV2Tests = process.env.RUN_DATABASE_V2_TESTS === "true";

const expectedColumns = {
    Category: ["store_id", "id", "parent_id", "catalog_profile_id", "code", "name", "slug", "description", "created_at", "updated_at"],
    Product: ["store_id", "id", "category_id", "product_kind", "name", "slug", "description", "attributes", "version", "base_price", "images", "status", "created_at", "updated_at"],
    Size: ["id", "name", "created_at", "updated_at"],
    ProductVariant: ["store_id", "id", "product_id", "size_id", "option_key", "price_override", "sku", "status", "created_at", "updated_at"],
    ProductOption: ["store_id", "id", "product_id", "code", "label", "sort_order"],
    ProductOptionValue: ["store_id", "id", "product_id", "option_id", "code", "label", "numeric_value", "sort_order"],
    VariantValue: ["store_id", "product_id", "variant_id", "option_id", "value_id"],
    Review: ["store_id", "id", "customer_id", "product_id", "order_item_id", "rating", "review_text", "created_at", "updated_at"],
    Banner: ["store_id", "id", "name", "image", "target_url", "status", "created_at", "updated_at"],
} as const;

describe.skipIf(!runDatabaseV2Tests)("Database V2 catalog typed models on PostgreSQL", () => {
    let sequelize: Sequelize;

    beforeAll(async () => {
        if (!env.V2_MIGRATIONS_TARGET_DATABASE?.endsWith("_test")) {
            throw new Error("Database V2 tests require an explicit _test database.");
        }
        await runV2Migrations("up");
        sequelize = new Sequelize(env.V2_MIGRATIONS_TARGET_DATABASE, env.DATABASE_USER, env.DATABASE_PASSWORD, {
            host: env.DATABASE_HOST, port: env.DATABASE_PORT, dialect: "postgres", logging: false,
        });
        await sequelize.authenticate();
    });

    afterAll(async () => sequelize?.close());

    it("maps each catalog model to its complete V2 table and composes internal associations", async () => {
        const module = createCatalogPersistenceModule(sequelize);
        expect(() => createV2ModelRegistry([module])).not.toThrow();
        expect(module.models.map(({ name }) => name).sort()).toEqual(Object.keys(expectedColumns).sort());

        for (const { name, model } of module.models) {
            const tableName = model.getTableName() as string;
            const fields = Object.entries(model.getAttributes())
                .map(([attributeName, attribute]) => attribute.field ?? attributeName)
                .sort();
            const table = await sequelize.getQueryInterface().describeTable(tableName);
            expect(fields).toEqual([...expectedColumns[name as keyof typeof expectedColumns]].sort());
            expect(Object.keys(table).sort()).toEqual(fields);
        }
    });
});
