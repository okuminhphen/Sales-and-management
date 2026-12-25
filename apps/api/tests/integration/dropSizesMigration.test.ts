import { randomUUID } from "node:crypto";
import { QueryTypes, Sequelize } from "sequelize";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { env } from "../../src/config/env.js";
import dropSizes from "../../src/database/v2/migrations/0015-drop-sizes.js";

/** The migration runs once on every real database, so it is tried here on small copies of the tables it reads. */
describe.skipIf(process.env.RUN_DATABASE_V2_TESTS !== "true")("Migration 0015 on a database that still has sizes", () => {
    const schema = `drop_sizes_${randomUUID().slice(0, 8)}`;
    let db: Sequelize;
    const run = async (...statements: string[]) => { for (const sql of statements) await db.query(sql); };
    const names = async (sql: string) => (await db.query<{ name: string }>(sql, { type: QueryTypes.SELECT })).map(({ name }) => name).sort();
    const columns = () => names(`SELECT column_name AS name FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = 'product_variants'`);
    const tables = () => names(`SELECT tablename AS name FROM pg_tables WHERE schemaname = '${schema}'`);

    beforeAll(async () => {
        const target = env.V2_MIGRATIONS_TARGET_DATABASE;
        if (!target?.endsWith("_test")) throw new Error("Requires an isolated test database.");
        db = new Sequelize(target, env.DATABASE_USER, env.DATABASE_PASSWORD, { host: env.DATABASE_HOST, port: env.DATABASE_PORT,
            dialect: "postgres", logging: false, dialectOptions: { options: `-c search_path=${schema}` } });
    });
    beforeEach(() => run(`DROP SCHEMA IF EXISTS ${schema} CASCADE`, `CREATE SCHEMA ${schema}`,
        "CREATE TABLE sizes (id bigint PRIMARY KEY, name text)",
        "CREATE TABLE product_variants (store_id bigint, id bigint, product_id bigint, sku text, size_id bigint REFERENCES sizes (id))",
        "CREATE INDEX idx_product_variants_size ON product_variants (size_id)",
        "CREATE TABLE product_options (store_id bigint, id bigint, code text)",
        "CREATE TABLE variant_values (store_id bigint, product_id bigint, variant_id bigint, option_id bigint, value_id bigint)",
        "CREATE TABLE assistant_runs (conversation_id bigint)", "CREATE INDEX idx_assistant_runs_conversation ON assistant_runs (conversation_id)",
        "INSERT INTO sizes VALUES (5, 'M')", "INSERT INTO product_options VALUES (1, 9, 'size')",
        "INSERT INTO product_variants VALUES (1, 11, 7, 'AO-M', 5), (1, 12, 8, 'BAN', NULL)"));
    afterAll(async () => { if (db) { await db.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); await db.close(); } });

    it("drops the old size and keeps every SKU with its choice", async () => {
        await run("INSERT INTO variant_values VALUES (1, 7, 11, 9, 3)");
        await dropSizes.up(db.getQueryInterface());
        expect(await columns()).toEqual(["id", "product_id", "sku", "store_id"]);
        expect(await tables()).not.toContain("sizes");
        expect(await names("SELECT sku AS name FROM product_variants")).toEqual(["AO-M", "BAN"]);
        expect(await names(`SELECT indexname AS name FROM pg_indexes WHERE schemaname = '${schema}'`)).toEqual([]);
    });

    it("changes nothing when a SKU would lose its size, and names that SKU", async () => {
        // The choice belongs to another shop, so it does not count.
        await run("INSERT INTO product_options VALUES (2, 9, 'size')", "INSERT INTO variant_values VALUES (2, 7, 11, 9, 3)");
        await expect(dropSizes.up(db.getQueryInterface())).rejects.toThrow("shop 1 SKU 11");
        expect(await columns()).toContain("size_id");
        expect(await tables()).toContain("sizes");
        expect(await names("SELECT name FROM sizes")).toEqual(["M"]);
    });
});
