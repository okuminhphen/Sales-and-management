import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { QueryTypes, type Sequelize } from "sequelize";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { env } from "../../src/config/env.js";
import { createV2Sequelize } from "../../src/database/v2/connection.js";
import { runV2Migrations } from "../../src/database/v2/migrate.js";
import { purgeExpiredSessions } from "../../src/modules/store-builder/persistence/session-retention.js";
import { readOpenExceptions } from "../../src/database/v2/reconcile.js";
import { readPilot } from "../../src/database/v2/read-pilot.js";
import { pilotReport, pilotTable } from "../../src/database/v2/pilot-report.js";

describe.skipIf(process.env.RUN_DATABASE_V2_TESTS !== "true")("Pilot on PostgreSQL", () => {
    let db: Sequelize, owner: string;
    const prefix = "private-" + randomUUID().slice(0, 8);
    const exclude = [prefix + "-internal"];
    const day = { from: "2001-06-01", to: "2001-06-01", exclude };
    const edited = { from: "2001-06-03", to: "2001-06-03", exclude };
    const sql = (query: string, replacements: unknown[] = []) => db.query(query, { replacements, type: QueryTypes.SELECT });

    beforeAll(async () => {
        const target = env.V2_MIGRATIONS_TARGET_DATABASE;
        if (!target?.endsWith("_test")) throw new Error("Requires a test database");
        await runV2Migrations("up");
        db = createV2Sequelize(target);
        // Other integration files may have left shops in the same observation window.
        const existing = await db.query<{ slug: string }>("SELECT slug FROM stores WHERE created_at < '2001-06-04 00:00Z'",
            { type: QueryTypes.SELECT });
        exclude.push(...existing.map(s => s.slug));
        const [actor] = await db.query<{ id: string }>(`INSERT INTO accounts (email, status, created_at, updated_at)
            VALUES (?, 'active', now(), now()) RETURNING id`, { replacements: [prefix + "@example.test"], type: QueryTypes.SELECT });
        owner = actor!.id;
        await sql(`INSERT INTO stores (industry_profile_id, owner_account_id, name, slug, creation_key, creation_hash, created_at, updated_at)
            SELECT p.id, ?, 'Private Shop', ? || suffix, suffix, 'hash', t::timestamptz, now()
            FROM (VALUES ('-a','fashion','2001-05-31 17:00Z'), ('-b','electronics','2001-06-01 16:59:59.999Z'),
                ('-one','fashion','2001-06-03 01:00Z'), ('-two','general','2001-06-03 01:00Z'), ('-other','electronics','2001-06-03 01:00Z'),
                ('-c','general','2001-06-01 01:00Z'), ('-internal','furniture','2001-06-01 02:00Z'),
                ('-before','fashion','2001-05-31 16:59:59.999Z'), ('-after','electronics','2001-06-01 17:00Z')) v(suffix, code, t)
            JOIN industry_profiles p ON p.code = v.code AND p.version = 1`, [owner, prefix]);
        // Same local keys in each shop. The second save must not reclassify the first.
        await sql(`INSERT INTO storefront_revisions (store_id, id, industry_profile_id, template_version_id, source, config, created_by_account_id, created_at)
            SELECT s.id, n, s.industry_profile_id, t.id, (ARRAY['initial','restore','agent','manual'])[n],
                '{"caption":"Private Page"}', ?, s.created_at + n * interval '1 minute'
            FROM stores s JOIN template_versions t ON t.industry_profile_id = s.industry_profile_id AND t.version = 1
            CROSS JOIN generate_series(1,4) n WHERE s.owner_account_id = ? AND (n <> 3 OR s.creation_key <> '-c')`, [owner, owner]);
        await sql(`INSERT INTO store_commands (store_id, actor_account_id, command_key, request_hash, action, created_at)
            SELECT id, ?, n::text, 'hash', action, '2001-06-01 17:00Z'::timestamptz + delay::interval
            FROM stores CROSS JOIN (VALUES (1,'publish','0 seconds'),(2,'unpublish','1 hour'),(3,'publish','3 days')) v(n,action,delay)
            WHERE owner_account_id = ? AND creation_key <> '-c'`, [owner, owner]);
        await sql(`INSERT INTO branches (store_id, code, name, address, created_at, updated_at)
            SELECT id, 'TEST', 'Private Branch', 'Private Address', now(), now() FROM stores WHERE owner_account_id = ?`, [owner]);
        await sql(`INSERT INTO orders (store_id, code, checkout_key, fulfillment_branch_id, created_by_account_id, channel, fulfillment_type,
            status, fulfillment_status, subtotal_amount, total_amount, customer_name, placed_at, fulfilled_at, created_at, updated_at)
            SELECT s.id, 'PRIVATE-ORDER', 'same', b.id, ?, 'in_store', 'carry_out','completed','fulfilled', 1, 1, 'Private Buyer',
                '2001-06-02 00:00Z', '2001-06-15 17:00Z'::timestamptz + CASE WHEN s.creation_key = '-a' THEN interval '0' ELSE interval '1 second' END,
                now(), now() FROM stores s JOIN branches b ON b.store_id = s.id WHERE s.owner_account_id = ?`, [owner, owner]);
        await sql(`INSERT INTO design_sessions (store_id,id,owner_account_id,base_revision_id,base_version,status,applied_revision_id,created_at,expires_at)
            SELECT id,n,?,1,1,state,CASE WHEN n = 1 THEN 3 END,created_at,created_at + interval '7 days'
            FROM stores CROSS JOIN (VALUES (1,'applied'),(2,'open'),(3,'discarded'),(4,'open')) v(n,state)
            WHERE owner_account_id = ? AND (creation_key IN ('-a','-b','-internal')
                OR (n = 1 AND creation_key IN ('-one','-two','-other')))`, [owner, owner]);
        await sql(`INSERT INTO design_runs (store_id,id,session_id,command_key,request_hash,kind,words,contract_version,status,question,
            created_at,deadline_at,finished_at,input_tokens,output_tokens)
            SELECT store_id,id,id,id::text,'hash','options','Private Brief',1,'succeeded',CASE WHEN id=4 THEN 'Private Question' END,
                created_at, expires_at,created_at + interval '1 second', 12, 4 FROM design_sessions WHERE owner_account_id = ?`, [owner]);
        await sql(`INSERT INTO design_candidates (store_id,id,session_id,run_id,position,title,reason,recommended,changed,config,created_at)
            SELECT d.store_id,d.id,d.id,d.id,1,'Private Option','Private Reason',s.creation_key IN ('-a','-one','-two'),'[]',
                CASE WHEN s.creation_key IN ('-one','-two','-other') THEN '{}' ELSE '{"caption":"Private Page"}' END::jsonb,d.created_at
            FROM design_sessions d JOIN stores s ON s.id=d.store_id WHERE d.owner_account_id = ? AND d.id <> 4`, [owner]);
        await sql(`INSERT INTO design_runs (store_id,id,session_id,command_key,request_hash,kind,parent_candidate_id,contract_version,status,
            error_code,created_at,deadline_at,finished_at)
            SELECT id,10+n,1,'edit'||n,'hash','refine',1,1,
                CASE WHEN n=2 THEN 'failed' ELSE 'succeeded' END, CASE WHEN n=2 THEN 'TIMEOUT' END, created_at + n*interval '10 seconds',
                created_at + interval '1 hour',created_at + n*interval '10 seconds' + interval '2 seconds'
            FROM stores CROSS JOIN (VALUES (1),(2),(3),(30)) v(n)
            WHERE owner_account_id = ? AND creation_key IN ('-a','-b') AND (n<>3 OR creation_key='-b')`, [owner]);
        await sql(`INSERT INTO design_candidates (store_id,id,session_id,run_id,parent_candidate_id,position,title,reason,recommended,changed,config,created_at)
            SELECT r.store_id,r.id,1,r.id,1,1,'','',false,'[]','{}',r.finished_at
            FROM design_runs r JOIN stores s ON s.id=r.store_id
            WHERE s.owner_account_id=? AND r.kind='refine' AND r.status='succeeded'`, [owner]);
        // Every edited page is marked false, including descendants of the suggested option.
        for (const [step, parent, shops] of [[1, "1", ["-one", "-two", "-other"]], [2, "8000123456789001", ["-two"]]] as const) {
            await sql(`WITH edits AS (
                INSERT INTO design_runs (store_id,id,session_id,command_key,request_hash,kind,parent_candidate_id,contract_version,
                    status,created_at,deadline_at,finished_at)
                SELECT id,8000123456789000 + ?,1,?,'hash','refine',?,1,'succeeded',created_at + ? * interval '10 seconds',
                    created_at + interval '1 hour',created_at + ? * interval '10 seconds' + interval '1 second'
                FROM stores WHERE owner_account_id=? AND creation_key IN (?)
                RETURNING store_id,id,parent_candidate_id,finished_at
            )
            INSERT INTO design_candidates (store_id,id,session_id,run_id,parent_candidate_id,position,title,reason,recommended,changed,config,created_at)
            SELECT e.store_id,e.id,1,e.id,e.parent_candidate_id,1,'','',false,'[]',
                CASE WHEN s.creation_key='-two' AND ?=1 THEN '{"step":1}' ELSE '{"caption":"Private Page"}' END::jsonb,e.finished_at
            FROM edits e JOIN stores s ON s.id=e.store_id`, [step, "edit" + step, parent, step, step, owner, shops, step]);
        }
        // The fixed dates isolate the shop cohort. Keep its sessions live until each expiry test.
        await sql("UPDATE design_sessions SET expires_at=now() + interval '7 days' WHERE owner_account_id=?", [owner]);
    }, 60000);

    afterAll(async () => {
        if (owner) {
            for (const table of ["outbox_events", "design_sessions", "orders", "customers", "shop_visits", "branches", "store_commands", "storefront_revisions"])
                await sql(`DELETE FROM ${table} WHERE store_id IN (SELECT id FROM stores WHERE owner_account_id = ?)`, [owner]);
            await sql("DELETE FROM stores WHERE owner_account_id = ?", [owner]);
            await sql("DELETE FROM accounts WHERE id = ?", [owner]);
        }
        await db?.close();
    });

    it("uses the Vietnamese creation day, first publication and actual handover across shops", async () => {
        const snapshot = await readPilot(db, day);
        const { total, solutions } = pilotReport(snapshot);
        expect(total.shops).toBe(3);
        expect(total.drafts).toMatchObject({ count: 3, medianMs: 180000, agent: { count: 2 }, manual: { count: 1, medianMs: 240000 } });
        expect(total.opening).toMatchObject({ numerator: 2, denominator: 3 });
        expect(total.orders).toMatchObject({ numerator: 1, denominator: 2 });
        expect(solutions.electronics.orders.numerator).toBe(0);
        expect(solutions.furniture.shops).toBe(0);
        const at = (time: string) => pilotReport({ ...snapshot, asOf: new Date(time) }).total;
        expect(at("2001-06-01T17:00:00Z").opening).toMatchObject({ numerator: 1, denominator: 1, waiting: 2 });
        expect(at("2001-06-15T16:59:59.999Z").orders).toMatchObject({ denominator: 0, waiting: 2 });
        expect(at("2001-06-15T17:00:00Z").orders).toMatchObject({ numerator: 1, denominator: 2 });
    });

    it("counts visits and online orders from each shop's first tracked day within the cohort", async () => {
        const ids = "SELECT id FROM stores WHERE owner_account_id = ?";
        try {
            await sql(`INSERT INTO shop_visits (store_id, day, step, hits)
                SELECT id, '2001-06-04', step, CASE WHEN creation_key = '-a' THEN n ELSE 2*n END
                FROM stores CROSS JOIN (VALUES ('visit',5), ('checkout',2)) v(step,n)
                WHERE owner_account_id = ? AND creation_key IN ('-a','-b','-internal')`, [owner]);
            await sql(`INSERT INTO customers (store_id, account_id, created_at, updated_at)
                SELECT id, ?, now(), now() FROM stores WHERE owner_account_id = ? AND creation_key = '-a'`, [owner, owner]);
            await sql(`INSERT INTO orders (store_id, code, checkout_key, customer_id, fulfillment_branch_id, channel, fulfillment_type,
                subtotal_amount, total_amount, placed_at, created_at, updated_at)
                SELECT b.store_id, k, k, c.id, b.id, 'online', 'store_pickup', 1, 1, now(), t::timestamptz, now()
                FROM branches b JOIN customers c ON c.store_id = b.store_id
                CROSS JOIN (VALUES ('early','2001-06-03 16:59:59Z'), ('tracked','2001-06-03 17:00Z')) v(k,t)
                WHERE b.store_id IN (${ids})`, [owner]);
            const { total, solutions } = pilotReport(await readPilot(db, day));
            expect(total.traffic).toEqual({ visits: 15, checkouts: 6, onlineOrders: 1, abandonmentPercent: 83.3 });
            expect(solutions.fashion.traffic.abandonmentPercent).toBe(50);
            expect(solutions.electronics.traffic.abandonmentPercent).toBe(100);
            expect(solutions.general.traffic.visits).toBeNull();
            expect(solutions.furniture.traffic.visits).toBeNull();
        } finally {
            await sql(`DELETE FROM orders WHERE store_id IN (${ids}) AND channel = 'online'`, [owner]);
            for (const table of ["customers", "shop_visits"]) await sql(`DELETE FROM ${table} WHERE store_id IN (${ids})`, [owner]);
        }
    });

    it("counts two vs three edits before use, open and discarded sessions, and questions without options", async () => {
        const report = pilotReport(await readPilot(db, day));
        expect(report.total.sessions).toMatchObject({ numerator: 1, denominator: 6, recommended: 1, other: 1, unknown: 0 });
        expect(report.solutions.electronics.sessions.numerator).toBe(0);
        expect(report.total.runs).toMatchObject({ succeeded: 13, asked: 2, errors: { TIMEOUT: 2 }, inputTokens: 96, outputTokens: 32 });
    });

    it.each([
        ["fashion", 1, true], ["general", 2, true], ["electronics", 1, false],
    ] as const)("follows the original option within the shop despite identical IDs (%s, %i edits)", async (solution, edits, recommended) => {
        const snapshot = await readPilot(db, edited);
        expect(snapshot.sessions.filter(s => s.solution === solution)).toEqual([{ solution, applied: true, edits, recommended }]);
    });

    it("prints clean JSON and keeps identifiers and private data out of both formats", async () => {
        const json = execFileSync(process.execPath, ["--import", "tsx", "src/database/v2/pilot.ts", "--json",
            "--from", edited.from, "--to", edited.to, "--exclude", exclude.join(",")], {
            encoding: "utf8", env: { ...process.env, DATABASE_NAME: env.V2_MIGRATIONS_TARGET_DATABASE },
        });
        expect(JSON.parse(json).total.shops).toBe(3);
        for (const output of [json, pilotTable(pilotReport(await readPilot(db, edited)))]) {
            expect(output).not.toMatch(/private|example\.test|happyshop|8000123456789|storeId|sessionId|revisionId|candidateId|orderId|accountId/i);
            expect(output).toContain("chưa ghi nhận");
        }
    }, 30000);

    it("never attributes duplicate matching pages to the recommendation", async () => {
        await sql(`INSERT INTO design_candidates (store_id,id,session_id,run_id,position,title,reason,recommended,changed,config,created_at)
            SELECT id,99,1,1,2,'','','false','[]','{"caption":"Private Page"}',created_at FROM stores WHERE owner_account_id=? AND creation_key='-a'`, [owner]);
        try {
            expect(pilotReport(await readPilot(db, day)).total.sessions.unknown).toBe(1);
        } finally {
            await sql("DELETE FROM design_candidates WHERE id=99 AND store_id IN (SELECT id FROM stores WHERE owner_account_id=?)", [owner]);
        }
    });

    it("ignores expired sessions, their candidate ancestry and their tokens even before cleanup", async () => {
        await sql("UPDATE design_sessions SET expires_at=statement_timestamp() WHERE owner_account_id=?", [owner]);
        try {
            const result = await readPilot(db, day);
            expect(result.shops).toHaveLength(3);
            expect(result.sessions).toEqual([]);
            expect(result.runs).toEqual([]);
        } finally {
            await sql("UPDATE design_sessions SET expires_at=now()+ interval '7 days' WHERE owner_account_id=?", [owner]);
        }
    });

    it("alerts on retained content and deletes it without an AI worker, keeping applied revisions", async () => {
        const transaction = await db.transaction();
        try {
            const execute = (query: string, replacements: unknown[]) =>
                db.query(query, { transaction, replacements, type: QueryTypes.SELECT });
            const expired = async () => (await readOpenExceptions(db, transaction)).find(row => row.code === "design_sessions_past_retention");
            const before = await expired();
            expect(before?.alert).toBe(true);
            const ids = await execute(`UPDATE design_sessions SET expires_at=now() - interval '10 minutes'
                WHERE owner_account_id=? AND status='applied' RETURNING id`, [owner]);
            expect(ids.length).toBeGreaterThan(0);
            expect(Number((await expired())!.count)).toBe(Number(before!.count) + ids.length);
            await purgeExpiredSessions(db, transaction);
            expect(Number((await expired())!.count)).toBe(0);
            const kept = await execute(`SELECT r.id FROM storefront_revisions r JOIN stores s ON s.id=r.store_id
                WHERE s.owner_account_id=? AND r.id=3 AND s.creation_key IN ('-a','-b','-internal','-one','-two','-other')`, [owner]);
            expect(kept).toHaveLength(ids.length);
            expect(await execute(`SELECT r.id FROM design_runs r JOIN stores s ON s.id=r.store_id
                WHERE s.owner_account_id=? AND r.session_id=1`, [owner])).toHaveLength(0);
            expect(await execute("SELECT id FROM design_sessions WHERE owner_account_id=? AND status='open'", [owner])).not.toHaveLength(0);
        } finally {
            await transaction.rollback();
        }
    });

    it("omits the legacy shop, even without filters, and runs only reads in one protected transaction", async () => {
        const rows = await sql("SELECT id FROM stores WHERE slug <> 'happyshop'");
        let settings: object[] = [];
        db.addHook("afterQuery", "checkPilot", async ({ transaction, type }) => {
            if (type !== QueryTypes.SELECT || !transaction) return;
            db.removeHook("afterQuery", "checkPilot");
            settings = await db.query(`SELECT current_setting('transaction_read_only') AS mode,
                current_setting('transaction_isolation') AS isolation`, { type: QueryTypes.SELECT, transaction });
        });
        const spy = vi.spyOn(db, "query");
        try {
            const snapshot = await readPilot(db, { exclude: [] });
            expect(snapshot.shops).toHaveLength(rows.length);
            const statements = spy.mock.calls.map(([query]) => String(query));
            expect(settings).toEqual([{ mode: "on", isolation: "repeatable read" }]);
            expect(statements.join(" ")).not.toMatch(/\b(INSERT|UPDATE|DELETE|TRUNCATE|CREATE|ALTER|DROP)\b/i);
            expect(statements.filter(s => s.includes("every shop:")).length).toBeGreaterThan(0);
            const transactions = new Set(spy.mock.calls.map(([, options]) => options?.transaction));
            expect(transactions.size).toBe(1);
            expect(transactions.has(undefined)).toBe(false);
        } finally {
            spy.mockRestore();
            db.removeHook("afterQuery", "checkPilot");
        }
    });

    it("returns zeros for an empty cohort", async () => {
        const report = pilotReport(await readPilot(db, { to: "1900-01-01", exclude }));
        expect(report.total.shops).toBe(0);
        expect(report.total.orders.percent).toBeNull();
        expect(report.total.runs.succeeded).toBe(0);
    });
});
