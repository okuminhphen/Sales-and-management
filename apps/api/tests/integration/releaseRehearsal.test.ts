import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { QueryTypes, type Sequelize } from "sequelize";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { env } from "../../src/config/env.js";
import { createV2Sequelize } from "../../src/database/v2/connection.js";
import { upgradeRehearsalCopy } from "../../src/database/v2/migrate.js";
import { rehearseRelease } from "../../src/database/v2/rehearse.js";

const where = { folder: process.env.PG_BIN || undefined, container: process.env.PG_TOOLS_CONTAINER || undefined };
const ready = process.env.RUN_DATABASE_V2_TESTS === "true" && Boolean(where.folder ?? where.container);

/** The source is a database of its own, one revision behind, so nothing here touches the shared test database. */
describe.skipIf(!ready)("Rehearsing a release", () => {
    const source = `r${randomUUID().slice(0, 8)}_rehearsal`, copy = `${source}_rehearsal`;
    let admin: Sequelize, db: Sequelize, folder: string;
    const databases = async () => (await admin.query<{ name: string }>("SELECT datname AS name FROM pg_database WHERE datname LIKE ?",
        { type: QueryTypes.SELECT, replacements: [`${source}%`] })).map(({ name }) => name).sort();

    beforeAll(async () => {
        if (!env.V2_MIGRATIONS_TARGET_DATABASE?.endsWith("_test")) throw new Error("Requires an isolated test database.");
        folder = await mkdtemp(path.join(tmpdir(), "rehearsal-"));
        admin = createV2Sequelize(env.V2_MIGRATIONS_TARGET_DATABASE);
        await admin.query(`CREATE DATABASE "${source}" TEMPLATE template0`);
        await upgradeRehearsalCopy(source);
        db = createV2Sequelize(source);
        const now = "statement_timestamp(), statement_timestamp()";
        for (const sql of [
            `INSERT INTO accounts (id, email, created_at, updated_at) VALUES (70, 'an@example.test', ${now})`,
            `INSERT INTO branches (store_id, id, code, name, address, created_at, updated_at) SELECT id, 71, 'Q3', 'Quận 3', '1 Test', ${now} FROM stores`,
            `INSERT INTO customers (store_id, id, account_id, created_at, updated_at) SELECT id, 72, 70, ${now} FROM stores`,
            `INSERT INTO orders (store_id, id, code, checkout_key, customer_id, fulfillment_branch_id, channel, fulfillment_type, subtotal_amount, total_amount,
                placed_at, created_at, updated_at) SELECT id, 73, 'DON-1', 'k1', 72, 71, 'online', 'store_pickup', 150000, 150000, statement_timestamp(), ${now} FROM stores`,
            "SELECT setval(pg_get_serial_sequence('orders', 'id'), 73)",
            // One revision back: the last migration only adds indexes.
            "DROP INDEX idx_orders_open, idx_orders_fulfilled, idx_refunds_open, idx_refunds_completed", "DELETE FROM database_v2_migrations WHERE name = '0020-order-reports'",
        ]) await db.query(sql);
    }, 60_000);
    afterAll(async () => {
        await db?.close();
        if (admin) { await admin.query(`DROP DATABASE IF EXISTS "${source}" WITH (FORCE)`); await admin.close(); }
        if (folder) await rm(folder, { recursive: true, force: true });
    });

    it("restores every value, upgrades the copy and leaves a record without customer data", async () => {
        const record = await rehearseRelease({ source, folder, where });
        expect(record).toMatchObject({ passed: true, restore: { differences: [] },
            upgrade: { migrations: ["0020-order-reports"], rewritten: ["database_v2_migrations: 19 rows became 20"], differences: [] } });
        expect(record.totals).toContainEqual({ topic: "orders", key: "pending unfulfilled", rows: "1", amount: "150000" });
        expect(record.decisions).toContainEqual({ code: "shops_without_owner", count: "1" });
        expect(record.decisions).toContainEqual({ code: "open_orders", count: "1" });
        const file = path.join(folder, record.backup.file);
        expect((await stat(file)).size).toBe(record.backup.bytes);
        const written = await readFile(`${file}.json`, "utf8");
        expect(JSON.parse(written)).toEqual(record);
        expect(written).not.toContain("example.test");
        expect(await databases()).toEqual([source]);
        // The original stays where it was.
        const [{ count }] = await db.query<{ count: string }>("SELECT COUNT(*) AS count FROM database_v2_migrations", { type: QueryTypes.SELECT });
        expect(count).toBe("19");
    }, 90_000);

    it("stops at a copy that is already there, and leaves it alone", async () => {
        await admin.query(`CREATE DATABASE "${copy}"`);
        try {
            await expect(rehearseRelease({ source, folder, where })).rejects.toThrow("already exists");
            expect(await databases()).toEqual([source, copy]);
        } finally {
            await admin.query(`DROP DATABASE "${copy}"`);
        }
    }, 30_000);

    it("removes its copy when a step fails", async () => {
        await db.query("UPDATE database_v2_migrations SET checksum = repeat('0', 64) WHERE name = '0001-identity-access'");
        await expect(rehearseRelease({ source, folder, where })).rejects.toThrow();
        expect(await databases()).toEqual([source]);
    }, 90_000);
});
