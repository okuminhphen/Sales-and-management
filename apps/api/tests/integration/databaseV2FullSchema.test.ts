import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { QueryTypes, Sequelize } from "sequelize";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { env } from "../../src/config/env.js";
import { runV2Migrations } from "../../src/database/v2/migrate.js";

type SchemaManifest = {
    tableCount: number;
    referenceCount: number;
    tableNames: string[];
};
type MigrationManifest = {
    migrations: Record<string, string>;
};

const manifestFile = fileURLToPath(
    new URL("../../../../docs/database-v2/schema-manifest.json", import.meta.url),
);
const manifest = JSON.parse(readFileSync(manifestFile, "utf8")) as SchemaManifest;
const designSource = readFileSync(new URL("../../../../docs/database-v2/target-schema.dbml", import.meta.url), "utf8");
// Migration 0007 omitted referential actions, which PostgreSQL reports as NO ACTION. Both refuse the change.
const implicitActionTables = new Set(["template_versions", "stores", "storefront_revisions", "storefronts", "store_commands"]);
const columnList = (value: string) => value.replace(/[() ]/g, "");
const expectedRelations = [...designSource.matchAll(
    /^Ref: (\w+)\.(\([^)]+\)|\w+) ([>-]) (\w+)\.(\([^)]+\)|\w+) \[delete: (\w+), update: (\w+)\]/gm,
)].map(([, leftTable, leftColumn, relation, rightTable, rightColumn, onDelete, onUpdate]) => {
    const tableName = relation === "-" ? rightTable : leftTable;
    const implicit = implicitActionTables.has(tableName);
    return {
        tableName,
        columnName: columnList(relation === "-" ? rightColumn : leftColumn),
        targetTable: relation === "-" ? leftTable : rightTable,
        targetColumn: columnList(relation === "-" ? leftColumn : rightColumn),
        onDelete: implicit ? "NO ACTION" : onDelete.toUpperCase(),
        onUpdate: implicit ? "NO ACTION" : onUpdate.toUpperCase(),
    };
});
const migrationManifestFile = fileURLToPath(
    new URL("../../../../docs/database-v2/migration-manifest.json", import.meta.url),
);
const migrationManifest = JSON.parse(
    readFileSync(migrationManifestFile, "utf8"),
) as MigrationManifest;
const migrationNames = [
    "0001-identity-access",
    "0002-catalog",
    "0003-commerce",
    "0004-fulfillment",
    "0005-inventory",
    "0006-communication",
    "0007-store-studio",
    "0008-store-scope",
    "0009-store-scope-required",
    "0010-category-profile",
    "0011-shop-list-indexes",
    "0012-shop-primary-keys",
    "0013-product-options",
    "0014-shop-in-every-query",
    "0015-drop-sizes",
    "0016-store-assistant",
    "0017-order-payment-mode",
    "0018-shop-payment-config",
    "0019-unsettled-payments",
    "0020-order-reports",
    "0021-cancelled-orders",
    "0022-shop-photos",
    "0023-shop-visits",
    "0024-shop-inbox",
];
const runDatabaseV2Tests = process.env.RUN_DATABASE_V2_TESTS === "true";

describe.skipIf(!runDatabaseV2Tests)("Database V2 full schema on PostgreSQL", () => {
    let sequelize: Sequelize;

    beforeAll(async () => {
        if (!env.V2_MIGRATIONS_TARGET_DATABASE?.endsWith("_test")) {
            throw new Error("Database V2 tests require an explicit _test database.");
        }
        await runV2Migrations("up");
        sequelize = new Sequelize(
            env.V2_MIGRATIONS_TARGET_DATABASE, env.DATABASE_USER, env.DATABASE_PASSWORD,
            { host: env.DATABASE_HOST, port: env.DATABASE_PORT, dialect: "postgres", logging: false },
        );
        await sequelize.authenticate();
    });

    afterAll(async () => {
        await sequelize?.close();
    });

    it("has exactly the designed business tables plus separate migration metadata", async () => {
        const tables = await sequelize.query<{ tableName: string }>(
            "SELECT table_name AS \"tableName\" FROM information_schema.tables WHERE table_schema = current_schema() AND table_type = 'BASE TABLE' ORDER BY table_name",
            { type: QueryTypes.SELECT },
        );
        const actual = tables.map((row) => row.tableName);
        expect(actual).toHaveLength(manifest.tableCount + 1);
        expect(actual).toEqual([...manifest.tableNames, "database_v2_migrations"].sort());
    });

    it("has the expected number of foreign keys across the schema", async () => {
        const foreignKeys = await sequelize.query<{ constraintName: string }>(
            "SELECT constraint_name AS \"constraintName\" FROM information_schema.table_constraints WHERE table_schema = current_schema() AND constraint_type = 'FOREIGN KEY'",
            { type: QueryTypes.SELECT },
        );
        expect(foreignKeys).toHaveLength(manifest.referenceCount);
    });

    it("matches every designed FK source, target and referential action, including one-to-one direction", async () => {
        expect(expectedRelations).toHaveLength(manifest.referenceCount);
        const actual = await sequelize.query<(typeof expectedRelations)[number]>(
            `SELECT c.conrelid::regclass::text AS "tableName", (SELECT string_agg(a.attname, ',' ORDER BY k.ord) FROM unnest(c.conkey) WITH ORDINALITY k(attnum, ord)
                     JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum) AS "columnName",
                    c.confrelid::regclass::text AS "targetTable", (SELECT string_agg(a.attname, ',' ORDER BY k.ord) FROM unnest(c.confkey) WITH ORDINALITY k(attnum, ord)
                     JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = k.attnum) AS "targetColumn",
                    CASE c.confdeltype WHEN 'a' THEN 'NO ACTION' WHEN 'r' THEN 'RESTRICT' WHEN 'c' THEN 'CASCADE' WHEN 'n' THEN 'SET NULL' ELSE 'SET DEFAULT' END AS "onDelete", CASE c.confupdtype WHEN 'a' THEN 'NO ACTION' WHEN 'r' THEN 'RESTRICT' WHEN 'c' THEN 'CASCADE' WHEN 'n' THEN 'SET NULL' ELSE 'SET DEFAULT' END AS "onUpdate"
             FROM pg_constraint c
             WHERE c.contype = 'f' AND c.connamespace = current_schema()::regnamespace`,
            { type: QueryTypes.SELECT },
        );
        expect(actual).toHaveLength(expectedRelations.length);
        for (const expected of expectedRelations) expect(actual).toContainEqual(expected);
    });

    it("has the primary key of the design on every table", async () => {
        const designed = [...designSource.matchAll(/^Table (\w+) \{([\s\S]*?)^\}/gm)].map(([, tableName, body]) => {
            const key = /^ {4}(\([^)]*\)|\w+) \[pk\]/m.exec(body) ?? /^ {2}(\w+) \w+(?:\([^)]*\))? \[pk\b/m.exec(body);
            return `${tableName} (${columnList(key?.[1] ?? "none")})`;
        });
        expect(designed).toHaveLength(manifest.tableCount);
        const actual = await sequelize.query<{ key: string }>(
            `SELECT c.conrelid::regclass || ' (' || (SELECT string_agg(a.attname, ',' ORDER BY k.position)
                 FROM unnest(c.conkey) WITH ORDINALITY k(attnum, position)
                 JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum) || ')' AS key
             FROM pg_constraint c
             WHERE c.contype = 'p' AND c.connamespace = current_schema()::regnamespace AND c.conrelid <> 'database_v2_migrations'::regclass`,
            { type: QueryTypes.SELECT },
        );
        expect(actual.map((row) => row.key).sort()).toEqual(designed.sort());
    });

    it("has every index the design names, on the designed columns in the designed order", async () => {
        const designed = [...designSource.matchAll(/^Table (\w+) \{([\s\S]*?)^\}/gm)].flatMap(([, tableName, body]) =>
            [...body.matchAll(/^ {4}(\([^)]*\)|\w+) \[[^\]]*name: '(\w+)'/gm)].map(([, columns, name]) =>
                ({ tableName, name, columns: columnList(columns) })));
        expect(designed).toHaveLength(102);
        const actual = await sequelize.query<(typeof designed)[number]>(
            `SELECT x.indrelid::regclass::text AS "tableName", x.indexrelid::regclass::text AS name,
                    (SELECT string_agg(pg_get_indexdef(x.indexrelid, k, true), ',' ORDER BY k) FROM generate_series(1, x.indnkeyatts) k) AS columns
             FROM pg_index x JOIN pg_class c ON c.oid = x.indrelid WHERE c.relnamespace = current_schema()::regnamespace`,
            { type: QueryTypes.SELECT },
        );
        // The design names the column of the case-insensitive SKU index, PostgreSQL reports its expression.
        const line = (index: (typeof designed)[number]) =>
            `${index.tableName}.${index.name} (${index.columns.replace("lower(sku::text)", "sku")})`;
        const built = new Set(actual.map(line));
        expect(designed.map(line).filter((index) => !built.has(index))).toEqual([]);
    });

    it("keeps all baseline CHECK constraints enforced, including every named design rule", async () => {
        const checks = await sequelize.query<{ name: string; enforced: string }>(
            `SELECT conname AS name, CASE WHEN convalidated THEN 'YES' ELSE 'NO' END AS enforced
             FROM pg_constraint
             WHERE connamespace = current_schema()::regnamespace AND contype = 'c'`,
            { type: QueryTypes.SELECT },
        );
        const namedRules = [...designSource.matchAll(/\[name: '(chk_[a-z0-9_]+)'\]/g)].map((match) => match[1]);
        expect(namedRules).toHaveLength(55);
        expect(checks).toHaveLength(139);
        expect(checks.every((check) => check.enforced === "YES")).toBe(true);
        for (const name of namedRules) expect(checks).toContainEqual({ name, enforced: "YES" });
    });

    it("records every migration once and has zero pending on rerun", async () => {
        await runV2Migrations("up");
        const executed = await sequelize.query<{ name: string }>(
            "SELECT name FROM database_v2_migrations ORDER BY name",
            { type: QueryTypes.SELECT },
        );
        expect(executed.map((row) => row.name)).toEqual(migrationNames);
        await runV2Migrations("up");
        const count = await sequelize.query<{ total: number }>(
            "SELECT COUNT(*)::int AS total FROM database_v2_migrations",
            { type: QueryTypes.SELECT },
        );
        expect(count[0]?.total).toBe(migrationNames.length);
    });

    it("stores a SHA-256 checksum for each executed migration", async () => {
        const rows = await sequelize.query<{ name: string; checksum: string }>(
            "SELECT name, checksum FROM database_v2_migrations ORDER BY name",
            { type: QueryTypes.SELECT },
        );
        expect(rows.map((row) => row.name)).toEqual(migrationNames);
        expect(rows.every((row) =>
            /^[a-f0-9]{64}$/.test(row.checksum) &&
            row.checksum === migrationManifest.migrations[row.name],
        )).toBe(true);
    });
});
