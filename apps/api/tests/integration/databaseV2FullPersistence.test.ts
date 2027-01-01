import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { QueryTypes, Sequelize, type Model, type ModelStatic } from "sequelize";
import { env } from "../../src/config/env.js";
import { runV2Migrations } from "../../src/database/v2/migrate.js";
import { createSalesV2Persistence } from "../../src/database/v2/models.js";

const runDatabaseV2Tests = process.env.RUN_DATABASE_V2_TESTS === "true";

type ForeignKeyRow = { tableName: string; columnName: string };

const dataTypeKey = (dataType: unknown): string => {
    if (typeof dataType === "object" && dataType && "key" in dataType) {
        return String(dataType.key);
    }
    return String(dataType).toUpperCase();
};

const modelTypeMatchesColumn = (modelType: string, columnType: string): boolean => {
    const actual = columnType.toUpperCase()
        .replace("CHARACTER VARYING", "VARCHAR").replace(/^CHARACTER\b/, "CHAR")
        .replace("NUMERIC", "DECIMAL").replace("JSONB", "JSON");
    if (modelType === "DATEONLY") return actual === "DATE";
    if (modelType === "DATE") return actual.startsWith("TIMESTAMP") || actual.startsWith("DATETIME");
    if (modelType === "BOOLEAN") return actual === "BOOLEAN";
    if (modelType === "ENUM") return actual.startsWith("VARCHAR");
    if (modelType === "INTEGER") return actual === "INTEGER";
    if (modelType === "STRING") return actual.startsWith("VARCHAR");
    return actual.startsWith(modelType);
};

describe.skipIf(!runDatabaseV2Tests)("Database V2 full typed persistence on PostgreSQL", () => {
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

    it("maps all enabled tables with matching columns, logical types and nullability", async () => {
        const persistence = createSalesV2Persistence(sequelize);
        expect(persistence.models.names()).toHaveLength(63);

        for (const name of persistence.models.names()) {
            const model = persistence.models.get(name);
            const tableName = model.getTableName() as string;
            const table = await sequelize.getQueryInterface().describeTable(tableName);
            await model.findAll({ limit: 1 });

            for (const [attributeName, attribute] of Object.entries(model.getAttributes())) {
                const columnName = attribute.field ?? attributeName;
                const column = table[columnName];
                const modelType = dataTypeKey(attribute.type);
                expect(column, `${name}.${columnName} must exist`).toBeDefined();
                expect(column.allowNull, `${name}.${columnName} nullability`).toBe(attribute.allowNull);
                expect(
                    modelTypeMatchesColumn(modelType, column.type),
                    `${name}.${columnName} type ${column.type} must map ${modelType}`,
                ).toBe(true);
            }
        }
    });

    it("represents every foreign key by id with a source-model belongsTo association", async () => {
        const persistence = createSalesV2Persistence(sequelize);
        const foreignKeys = await sequelize.query<ForeignKeyRow>(`
            SELECT c.conrelid::regclass::text AS "tableName", a.attname AS "columnName"
            FROM pg_constraint c
            JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[cardinality(c.conkey)]
            WHERE c.contype = 'f' AND c.connamespace = current_schema()::regnamespace
              -- The shop half of (store_id, x_id) has no association. Studio joins its composite keys in SQL.
              AND CASE WHEN c.conrelid::regclass::text IN ('storefront_revisions', 'storefronts', 'store_commands',
                  'store_assets', 'shop_visits', 'design_sessions', 'design_runs', 'design_candidates')
                  THEN cardinality(c.conkey) = 1 ELSE a.attname <> 'store_id' END
            ORDER BY 1, 2
        `, { type: QueryTypes.SELECT });
        expect(foreignKeys).toHaveLength(123);

        const modelsByTable = new Map<string, ModelStatic<Model>>(
            persistence.models.names().map((name) => {
                const model = persistence.models.get(name);
                return [model.getTableName() as string, model];
            }),
        );

        for (const foreignKey of foreignKeys) {
            const model = modelsByTable.get(foreignKey.tableName);
            expect(model, `model for ${foreignKey.tableName}`).toBeDefined();
            const matchingAttributes = Object.entries(model!.getAttributes())
                .filter(([attributeName, attribute]) => (attribute.field ?? attributeName) === foreignKey.columnName)
                .map(([attributeName]) => attributeName);
            const associations = Object.values(model!.associations);
            expect(
                associations.some(
                    (association) => association.associationType === "BelongsTo" &&
                        matchingAttributes.includes(association.foreignKey),
                ),
                `${foreignKey.tableName}.${foreignKey.columnName} needs a belongsTo association`,
            ).toBe(true);
        }
    });
});
