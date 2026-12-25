import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import { QueryTypes, Transaction } from "sequelize";
import { databaseEnv, type DatabaseEnv } from "../../config/database-env.js";
import { createV2Sequelize } from "./connection.js";
import { upgradeRehearsalCopy } from "./migrate.js";
import { createSalesV2Persistence } from "./models.js";
import { dumpDatabase, restoreDatabase, type ToolLocation } from "./postgres-tools.js";
import { compareRestore, compareTotals, compareUpgrade, readFingerprint, readOpenExceptions, readTotals,
    type OpenException, type Total } from "./reconcile.js";
import { assertV2RuntimeReady } from "./runtime.js";
import { REHEARSAL_SUFFIX } from "./target-guard.js";

export type RehearsalOptions = { source: string; folder: string; keep?: boolean; where?: ToolLocation; settings?: DatabaseEnv };
export type RehearsalRecord = {
    passed: boolean;
    source: string;
    startedAt: string;
    backup: { file: string; bytes: number; sha256: string; seconds: number };
    restore: { seconds: number; differences: string[] };
    upgrade: { seconds: number; migrations: string[]; rewritten: string[]; differences: string[] };
    totals: Total[];
    decisions: OpenException[];
};

const timed = async <T>(work: () => Promise<T>): Promise<[T, number]> => {
    const start = performance.now();
    return [await work(), Math.round((performance.now() - start) / 100) / 10];
};
const sha256 = async (file: string): Promise<string> => {
    const hash = createHash("sha256");
    for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer);
    return hash.digest("hex");
};

/** Backs a database up, restores it next to the original, upgrades the copy and compares both. It only reads the original. */
export const rehearseRelease = async ({ source, folder, keep = false, where = {}, settings = databaseEnv }: RehearsalOptions): Promise<RehearsalRecord> => {
    const copy = `${source}${REHEARSAL_SUFFIX}`;
    // PostgreSQL cuts a longer name off, and the copy could then carry the name of another database.
    if (!/^[A-Za-z0-9_]+$/.test(source) || copy.length > 63) throw new Error("The database name must be plain and short enough for a copy.");
    const startedAt = new Date().toISOString();
    const file = path.join(folder, `${source}-${startedAt.replace(/[:.]/g, "-")}.dump`);
    await mkdir(folder, { recursive: true });
    const original = createV2Sequelize(source, settings);
    let created = false;
    try {
        const [{ taken }] = await original.query<{ taken: boolean }>("SELECT EXISTS (SELECT 1 FROM pg_database WHERE datname = ?) AS taken",
            { type: QueryTypes.SELECT, replacements: [copy] });
        if (taken) throw new Error(`Database ${copy} already exists. Look at it, then remove it yourself.`);

        // One snapshot for the numbers and for the backup, so orders placed meanwhile are in neither.
        const [before, backupSeconds] = await original.transaction({ isolationLevel: Transaction.ISOLATION_LEVELS.REPEATABLE_READ }, async (transaction) => {
            await original.query("SET TRANSACTION READ ONLY", { transaction });
            await original.query("SET LOCAL idle_in_transaction_session_timeout = 0", { transaction });
            const [{ snapshot }] = await original.query<{ snapshot: string }>("SELECT pg_export_snapshot() AS snapshot", { type: QueryTypes.SELECT, transaction });
            const read = { rows: await readFingerprint(original, transaction), totals: await readTotals(original, transaction) };
            const [, seconds] = await timed(() => dumpDatabase(file, snapshot, { database: source, settings, where }));
            return [read, seconds] as const;
        });

        await original.query(`CREATE DATABASE "${copy}" TEMPLATE template0`);
        created = true;
        const [, restoreSeconds] = await timed(() => restoreDatabase(file, { database: copy, settings, where }));
        const restored = createV2Sequelize(copy, settings);
        try {
            const differences = compareRestore(before.rows, await readFingerprint(restored));
            const [migrations, upgradeSeconds] = await timed(() => upgradeRehearsalCopy(copy));
            const totals = await readTotals(restored);
            const totalDifferences = compareTotals(before.totals, totals);
            const rewritten = compareUpgrade(before.rows, await readFingerprint(restored));
            await assertV2RuntimeReady(createSalesV2Persistence(restored));
            const record: RehearsalRecord = {
                passed: differences.length === 0 && totalDifferences.length === 0,
                source, startedAt,
                backup: { file: path.basename(file), bytes: (await stat(file)).size, sha256: await sha256(file), seconds: backupSeconds },
                restore: { seconds: restoreSeconds, differences },
                upgrade: { seconds: upgradeSeconds, migrations, rewritten, differences: totalDifferences },
                totals, decisions: await readOpenExceptions(restored),
            };
            await writeFile(`${file}.json`, `${JSON.stringify(record, null, 2)}\n`, { flag: "wx" });
            return record;
        } finally {
            await restored.close();
        }
    } finally {
        if (created && !keep) await original.query(`DROP DATABASE "${copy}" WITH (FORCE)`);
        await original.close();
    }
};

const runFromCli = async (): Promise<void> => {
    const { values } = parseArgs({ options: { out: { type: "string" }, keep: { type: "boolean", default: false } } });
    if (!values.out) throw new Error("Name a safe folder for the backup: npm run db:rehearse --workspace @sales/api -- --out <folder>");
    const record = await rehearseRelease({ source: databaseEnv.DATABASE_NAME, folder: path.resolve(process.env.INIT_CWD ?? ".", values.out), keep: values.keep,
        where: { folder: process.env.PG_BIN || undefined, container: process.env.PG_TOOLS_CONTAINER || undefined } });
    const { totals, ...summary } = record;
    console.log(JSON.stringify(summary, null, 2));
    console.log(`${record.passed ? "PASSED" : "FAILED"}. ${totals.length} totals are in ${record.backup.file}.json, next to the backup.`);
    if (!record.passed) process.exitCode = 1;
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    runFromCli().catch((error: unknown) => {
        console.error(error instanceof Error ? error.message : error);
        process.exitCode = 1;
    });
}
