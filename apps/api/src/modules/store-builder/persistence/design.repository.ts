import { createHash, randomUUID } from "node:crypto";
import { QueryTypes, type Transaction } from "sequelize";
import type { V2Persistence } from "../../../database/v2/persistence.js";
import { retryV2Transaction } from "../../../database/v2/transaction-retry.js";
import { RequestProblem } from "../../../shared/http/data-endpoint.js";
import type { Solution } from "../../catalog/application/product-profiles.js";
import type { StorefrontConfig } from "../../stores/application/storefront-config.js";
import { prepareDesign } from "../application/design-request.js";
import { contractVersion, type PagePart } from "../application/assistant.contract.js";
import { pageReferences } from "../../stores/application/storefront-references.js";
import type { ClaimedRun, DesignRuns, RunOutcome } from "../application/store-assistant.worker.js";
import type { StudioRepository } from "../../stores/persistence/studio.repository.js";
import type { Application, OpenSession, StartRun } from "../interfaces/http/store-assistant.routes.js";

const runsPerDay = 10;
type Shop = { name: string; status: string; version: string; draftRevisionId: string };
type Session = { status: "open" | "applied" | "discarded"; baseVersion: string; expiresAt: Date; over: boolean };
type Run = { runId: string; kind: "options" | "refine"; status: string; errorCode: string | null; question: string | null };
type Candidate = {
    candidateId: string; runId: string; parentId: string | null; title: string; recommended: boolean;
    reason: string; tradeoff: string | null; changed: PagePart[]; config: StorefrontConfig;
};
type Started = { sessionId: string; runId: string };
type Queued = { storeId: string; runId: string; sessionId: string; kind: Run["kind"]; words: string; locked: PagePart[]; parentId: string | null };

const hashOf = (data: object): string => createHash("sha256").update(JSON.stringify(data)).digest("hex");
/** A waiting run gets two minutes. A worker that takes it has 45 seconds. */
const waiting = "statement_timestamp() + interval '2 minutes'";
const working = "statement_timestamp() + interval '45 seconds'";

/** The sessions of the store assistant. The runs in it are the queue of its workers. */
export class DesignRepository implements DesignRuns {
    constructor(private readonly persistence: V2Persistence, private readonly studio: StudioRepository) {}

    private select<T extends object>(sql: string, replacements: unknown[], transaction?: Transaction): Promise<T[]> {
        return this.persistence.sequelize.query<T>(sql, { type: QueryTypes.SELECT, replacements, transaction });
    }
    private async run(sql: string, replacements: unknown[], transaction?: Transaction): Promise<void> {
        await this.persistence.sequelize.query(sql, { replacements, transaction });
    }
    private transaction<T>(work: (transaction: Transaction) => Promise<T>): Promise<T> {
        return retryV2Transaction(() => this.persistence.inTransaction(work));
    }
    /** Locks the account before the shop, as saving a page does. Two commands of one owner wait for each other and never cross. */
    private commandOf<T>(actor: string, work: (transaction: Transaction) => Promise<T>): Promise<T> {
        return this.transaction(async (tx) => {
            const [account] = await this.select("SELECT id FROM accounts WHERE id = ? AND status = 'active' AND email_verified_at IS NOT NULL FOR UPDATE", [actor], tx);
            if (!account) throw new RequestProblem(403, "VERIFIED_ACCOUNT_REQUIRED");
            return work(tx);
        });
    }

    /** Only the owner of an open shop has an assistant. Locking the shop puts its commands in a row. */
    private async shop(actor: string, storeId: string, tx?: Transaction): Promise<Shop> {
        const [shop] = await this.select<Shop>(`SELECT s.name, s.status, f.version, f.draft_revision_id AS "draftRevisionId"
            FROM stores s JOIN storefronts f ON f.store_id = s.id WHERE s.owner_account_id = ? AND s.id = ?${tx ? " FOR NO KEY UPDATE OF s" : ""}`, [actor, storeId], tx);
        if (!shop) throw new RequestProblem(404, "STORE_NOT_FOUND");
        if (shop.status !== "active") throw new RequestProblem(403, "STORE_SUSPENDED");
        return shop;
    }

    private async session(actor: string, storeId: string, sessionId: string, tx?: Transaction): Promise<Session> {
        const [session] = await this.select<Session>(`SELECT status, base_version AS "baseVersion", expires_at AS "expiresAt",
            expires_at <= statement_timestamp() AS over FROM design_sessions WHERE store_id = ? AND id = ? AND owner_account_id = ?${tx ? " FOR UPDATE" : ""}`,
        [storeId, sessionId, actor], tx);
        if (!session || session.over) throw new RequestProblem(404, "SESSION_NOT_FOUND");
        return session;
    }

    /** A run past its deadline has failed, whether a worker noticed or not. */
    private endOverdue(storeId: string, tx?: Transaction): Promise<void> {
        return this.run(`UPDATE design_runs SET status = 'failed', error_code = 'TIMEOUT', lease_token = NULL, finished_at = statement_timestamp()
            WHERE store_id = ? AND status IN ('queued', 'running') AND deadline_at <= statement_timestamp()`, [storeId], tx);
    }

    private async command(storeId: string, key: string, hash: string, tx: Transaction): Promise<Started | null> {
        const [sent] = await this.select<Started & { hash: string }>(`SELECT session_id AS "sessionId", id AS "runId", request_hash AS hash
            FROM design_runs WHERE store_id = ? AND command_key = ?`, [storeId, key], tx);
        if (!sent) return null;
        if (sent.hash !== hash) throw new RequestProblem(409, "IDEMPOTENCY_CONFLICT");
        return { sessionId: sent.sessionId, runId: sent.runId };
    }

    private async mayRun(storeId: string, tx: Transaction): Promise<void> {
        await this.endOverdue(storeId, tx);
        const [used] = await this.select<{ active: boolean; today: number; wait: number }>(`SELECT COALESCE(bool_or(status IN ('queued', 'running')), FALSE) AS active,
            CAST(COUNT(*) AS INT) AS today, CAST(CEIL(EXTRACT(EPOCH FROM MIN(created_at) + interval '1 day' - statement_timestamp())) AS INT) AS wait
            FROM design_runs WHERE store_id = ? AND created_at > statement_timestamp() - interval '1 day'`, [storeId], tx);
        if (used.active) throw new RequestProblem(409, "RUN_IN_PROGRESS");
        if (used.today >= runsPerDay) throw new RequestProblem(429, "QUOTA_EXCEEDED", undefined, Math.max(used.wait, 1));
    }

    private async queue(storeId: string, sessionId: string, key: string, hash: string, input: StartRun, tx: Transaction): Promise<Started> {
        const refine = input.kind === "refine" ? input : null;
        const [{ id }] = await this.select<{ id: string }>(`INSERT INTO design_runs
            (store_id, session_id, command_key, request_hash, kind, parent_candidate_id, words, locked, contract_version, deadline_at, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ${waiting}, statement_timestamp()) RETURNING id`,
        [storeId, sessionId, key, hash, input.kind, refine?.candidateId ?? null, input.kind === "refine" ? input.instruction : input.description,
            JSON.stringify(refine?.locked ?? []), contractVersion], tx) as [{ id: string }];
        return { sessionId, runId: id };
    }

    open(actor: string, storeId: string, key: string, input: OpenSession): Promise<Started> {
        const hash = hashOf(input);
        return this.commandOf(actor, async (tx) => {
            const shop = await this.shop(actor, storeId, tx);
            const sent = await this.command(storeId, key, hash, tx);
            if (sent) return sent;
            if (shop.version !== input.expectedVersion) throw new RequestProblem(409, "STALE_DRAFT");
            await this.mayRun(storeId, tx);
            const [{ id }] = await this.select<{ id: string }>(`INSERT INTO design_sessions
                (store_id, owner_account_id, base_revision_id, base_version, created_at, expires_at)
                VALUES (?, ?, ?, ?, statement_timestamp(), statement_timestamp() + interval '7 days') RETURNING id`,
            [storeId, actor, shop.draftRevisionId, shop.version], tx) as [{ id: string }];
            return this.queue(storeId, id, key, hash, { kind: "options", description: input.description }, tx);
        });
    }

    start(actor: string, storeId: string, sessionId: string, key: string, input: StartRun): Promise<Started> {
        const hash = hashOf({ sessionId, ...input });
        return this.commandOf(actor, async (tx) => {
            await this.shop(actor, storeId, tx);
            const session = await this.session(actor, storeId, sessionId, tx);
            const sent = await this.command(storeId, key, hash, tx);
            if (sent) return sent;
            if (session.status !== "open") throw new RequestProblem(409, "SESSION_CLOSED");
            if (input.kind === "refine") {
                const [parent] = await this.select("SELECT id FROM design_candidates WHERE store_id = ? AND session_id = ? AND id = ?", [storeId, sessionId, input.candidateId], tx);
                if (!parent) throw new RequestProblem(404, "CANDIDATE_NOT_FOUND");
            }
            await this.mayRun(storeId, tx);
            return this.queue(storeId, sessionId, key, hash, input, tx);
        });
    }

    async read(actor: string, storeId: string, sessionId: string) {
        await this.shop(actor, storeId);
        const { status, baseVersion, expiresAt } = await this.session(actor, storeId, sessionId);
        await this.endOverdue(storeId);
        const [runs, candidates, [used]] = await Promise.all([
            this.select<Run>(`SELECT id AS "runId", kind, status, error_code AS "errorCode", question FROM design_runs
                WHERE store_id = ? AND session_id = ? ORDER BY id DESC LIMIT 1`, [storeId, sessionId]),
            status === "discarded" ? [] : this.select<Candidate>(`SELECT id AS "candidateId", run_id AS "runId", parent_candidate_id AS "parentId", title, recommended,
                reason, tradeoff, changed, config FROM design_candidates WHERE store_id = ? AND session_id = ? ORDER BY id`, [storeId, sessionId]),
            this.select<{ today: number }>(`SELECT CAST(COUNT(*) AS INT) AS today FROM design_runs
                WHERE store_id = ? AND created_at > statement_timestamp() - interval '1 day'`, [storeId]),
        ]);
        return { sessionId, status, baseVersion, expiresAt, runsLeft: Math.max(0, runsPerDay - (used?.today ?? 0)), run: runs[0] ?? null, candidates };
    }

    async cancel(actor: string, storeId: string, sessionId: string, runId: string) {
        await this.commandOf(actor, async (tx) => {
            await this.shop(actor, storeId, tx);
            await this.session(actor, storeId, sessionId, tx);
            const [run] = await this.select("SELECT id FROM design_runs WHERE store_id = ? AND session_id = ? AND id = ?", [storeId, sessionId, runId], tx);
            if (!run) throw new RequestProblem(404, "RUN_NOT_FOUND");
            await this.stop(storeId, sessionId, tx, runId);
        });
        return this.read(actor, storeId, sessionId);
    }

    private stop(storeId: string, sessionId: string, tx: Transaction, runId?: string): Promise<void> {
        return this.run(`UPDATE design_runs SET status = 'cancelled', lease_token = NULL, finished_at = statement_timestamp()
            WHERE store_id = ? AND session_id = ? AND status IN ('queued', 'running')${runId ? " AND id = ?" : ""}`, [storeId, sessionId, ...(runId ? [runId] : [])], tx);
    }

    /** Forgets the words and the pages. The rows stay until the session expires, because they count for the day. */
    discard(actor: string, storeId: string, sessionId: string) {
        return this.commandOf(actor, async (tx) => {
            await this.shop(actor, storeId, tx);
            const { status } = await this.session(actor, storeId, sessionId, tx);
            if (status === "applied") throw new RequestProblem(409, "SESSION_CLOSED");
            await this.stop(storeId, sessionId, tx);
            await this.run("UPDATE design_sessions SET status = 'discarded' WHERE store_id = ? AND id = ?", [storeId, sessionId], tx);
            await this.run("UPDATE design_runs SET words = NULL, question = NULL WHERE store_id = ? AND session_id = ?", [storeId, sessionId], tx);
            await this.run(`UPDATE design_candidates SET title = '', reason = '', tradeoff = NULL, config = '{}', changed = '[]'
                WHERE store_id = ? AND session_id = ?`, [storeId, sessionId], tx);
            return { sessionId, status: "discarded" as const };
        });
    }

    /** The session the owner left open last, so closing the tab loses nothing. */
    async latest(actor: string, storeId: string) {
        await this.shop(actor, storeId);
        const [session] = await this.select<{ id: string }>(`SELECT id FROM design_sessions WHERE store_id = ? AND owner_account_id = ? AND status = 'open'
            AND expires_at > statement_timestamp() ORDER BY id DESC LIMIT 1`, [storeId, actor]);
        return session ? this.read(actor, storeId, session.id) : null;
    }

    /** Only this turns a proposal into the draft of the shop. Nothing here can publish it. */
    apply(actor: string, storeId: string, sessionId: string, key: string, input: Application) {
        return this.studio.adopt(actor, storeId, key, { sessionId, ...input }, {
            find: async (tx) => {
                const session = await this.session(actor, storeId, sessionId, tx);
                if (session.status !== "open") throw new RequestProblem(409, "SESSION_CLOSED");
                if (session.baseVersion !== input.expectedVersion) throw new RequestProblem(409, "STALE_DRAFT");
                const [candidate] = await this.select<{ config: unknown }>("SELECT config FROM design_candidates WHERE store_id = ? AND session_id = ? AND id = ?",
                    [storeId, sessionId, input.candidateId], tx);
                if (!candidate) throw new RequestProblem(404, "CANDIDATE_NOT_FOUND");
                return candidate.config;
            },
            close: async (revisionId, tx) => {
                await this.stop(storeId, sessionId, tx);
                await this.run("UPDATE design_sessions SET status = 'applied', applied_revision_id = ? WHERE store_id = ? AND id = ?", [revisionId, storeId, sessionId], tx);
            },
        });
    }

    async claim(): Promise<ClaimedRun | null> {
        const lease = randomUUID();
        return this.transaction(async (tx) => {
            const [run] = await this.select<Queued>(`/* every shop: one worker answers all of them */
                UPDATE design_runs SET status = 'running', lease_token = ?, deadline_at = ${working}
                WHERE (store_id, id) = (SELECT store_id, id FROM design_runs WHERE status = 'queued' AND deadline_at > statement_timestamp()
                    ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED)
                RETURNING store_id AS "storeId", id AS "runId", session_id AS "sessionId", kind, words, locked, parent_candidate_id AS "parentId"`, [lease], tx);
            return run ? this.toRequest(run, lease, tx) : null;
        });
    }

    /** Everything the model gets to see: the page, the words of the owner and the names of groups and goods. */
    private async toRequest(run: Queued, lease: string, tx: Transaction): Promise<ClaimedRun> {
        const { storeId, runId, sessionId } = run;
        const [shop] = await this.select<{ name: string; solution: Solution; config: unknown }>(`SELECT s.name, p.code AS solution, COALESCE(c.config, r.config) AS config
            FROM design_sessions d JOIN stores s ON s.id = d.store_id JOIN industry_profiles p ON p.id = s.industry_profile_id
            JOIN storefront_revisions r ON r.store_id = d.store_id AND r.id = d.base_revision_id
            LEFT JOIN design_candidates c ON c.store_id = d.store_id AND c.session_id = d.id AND c.id = ?
            WHERE d.store_id = ? AND d.id = ?`, [run.parentId, storeId, sessionId], tx) as [{ name: string; solution: Solution; config: unknown }];
        const list = (table: "categories" | "products", only = "") => this.select<{ id: string; name: string }>(
            `SELECT id, name FROM ${table} WHERE store_id = ?${only} ORDER BY id DESC LIMIT 40`, [storeId], tx);
        const [photos] = await this.select<{ present: boolean }>(
            "SELECT EXISTS (SELECT 1 FROM store_assets WHERE store_id = ?) AS present", [storeId], tx);
        const { request, original } = prepareDesign({
            ...shop, hasPhotos: photos.present,
            categories: await list("categories"), products: await list("products", " AND status = 'active'"),
        }, run);
        return { storeId, runId, sessionId, lease, request, original };
    }

    finish({ storeId, runId, sessionId, lease }: ClaimedRun, outcome: RunOutcome): Promise<boolean> {
        return this.transaction(async (tx) => {
            // The same order of locks as every command: the shop, the session, the run.
            const [shop] = await this.select<{ owner: string }>("SELECT owner_account_id AS owner FROM stores WHERE id = ? AND status = 'active' FOR NO KEY UPDATE", [storeId], tx);
            const [session] = await this.select(`SELECT id FROM design_sessions WHERE store_id = ? AND id = ? AND owner_account_id = ? AND status = 'open'
                AND expires_at > statement_timestamp() FOR UPDATE`, [storeId, sessionId, shop?.owner ?? null], tx);
            const [run] = await this.select<{ parentId: string | null }>(`SELECT parent_candidate_id AS "parentId" FROM design_runs WHERE store_id = ? AND id = ?
                AND status = 'running' AND lease_token = ? AND deadline_at > statement_timestamp() FOR UPDATE`, [storeId, runId, lease], tx);
            if (!session || !run) return false;
            let proposal = "proposal" in outcome ? outcome.proposal : null;
            // A photo may have disappeared while the model was working. Never mutate a locked part to compensate.
            if (proposal && "pages" in proposal) {
                const photos = proposal.pages.flatMap(item => pageReferences(item.page)).filter(ref => ref.of === "asset");
                if ((await this.studio.missing(storeId, photos, tx)).length) {
                    proposal = { question: "Một ảnh đã bị xóa. Bạn muốn tạo lại phương án với những ảnh còn lại không?" };
                }
            }
            const { usage } = outcome;
            await this.run(`UPDATE design_runs SET status = ?, error_code = ?, question = ?, model_ref = ?, input_tokens = ?, output_tokens = ?,
                lease_token = NULL, finished_at = statement_timestamp() WHERE store_id = ? AND id = ?`,
            [proposal ? "succeeded" : "failed", "error" in outcome ? outcome.error : null, proposal && "question" in proposal ? proposal.question : null,
                usage?.model ?? null, usage?.inputTokens ?? null, usage?.outputTokens ?? null, storeId, runId], tx);
            if (!proposal || !("pages" in proposal)) return true;
            for (const [index, page] of proposal.pages.entries()) {
                await this.run(`INSERT INTO design_candidates
                    (store_id, session_id, run_id, parent_candidate_id, position, title, reason, tradeoff, recommended, changed, config, created_at)
                    VALUES (?, ?, ?, ?, ?, COALESCE(?, (SELECT title FROM design_candidates WHERE store_id = ? AND id = ?)), ?, ?, ?, ?, ?, statement_timestamp())`,
                [storeId, sessionId, runId, run.parentId, index + 1, page.title, storeId, run.parentId, page.reason, page.tradeoff, page.recommended,
                    JSON.stringify(page.changed), JSON.stringify(page.page)], tx);
            }
            return true;
        });
    }

    async sweep(): Promise<void> {
        await this.run(`/* every shop: one worker ends overdue runs for all of them */
            UPDATE design_runs SET status = 'failed', error_code = 'TIMEOUT', lease_token = NULL, finished_at = statement_timestamp()
            WHERE status IN ('queued', 'running') AND deadline_at <= statement_timestamp()`, []);
        await this.run("/* every shop: nothing is kept longer than promised */ DELETE FROM design_sessions WHERE expires_at <= statement_timestamp()", []);
    }
}
