import { createHash, randomUUID } from "node:crypto";
import { QueryTypes, type Transaction, UniqueConstraintError } from "sequelize";
import type { V2Persistence } from "../../../database/v2/persistence.js";
import { retryV2Transaction } from "../../../database/v2/transaction-retry.js";
import { invalidInput, problemDetails, RequestProblem, type ProblemDetail } from "../../../shared/http/data-endpoint.js";
import { pageChoices, type Solution } from "../../catalog/application/product-profiles.js";
import { insertStarterCategories } from "../../catalog/persistence/catalog-category-command-v2.repository.js";
import { inStock } from "../../catalog/persistence/shop-products.repository.js";
import { STORE_OWNER_ROLE } from "../../identity-access/application/access-context.js";
import { photoLimit, type PhotoCommand, type ShopPhoto } from "../application/shop-photos.js";
import { withPageImages } from "./page-images.js";
import { LEGACY_STORE_SLUG } from "./legacy-store.js";
import { storefrontConfig } from "../application/storefront-config.js";
import { plainPage, readPage } from "../application/storefront-page.js";
import { presetConfig } from "../application/storefront-presets.js";
import { pageReferences, type PageReference } from "../application/storefront-references.js";
import { draftConfig, industryCode, industryManifest,
    type NewShop, type DraftEdit, type RevisionChoice, type StatusChange } from "../application/studio.contract.js";

type Created = { storeId: string; draftRevisionId: string; version: string };
type Existing = Created & { requestHash: string };
type Opened = Created & { slug: string };
type Summary = { storeId: string; name: string; slug: string; industryCode: Solution; status: string };
type Draft = Summary & Created & { liveRevisionId: string | null; config: unknown; templateId: string; manifestText: string };
type Revision = { config: unknown; templateId: string };
/** Which saved page is the draft and which one customers see. */
type Pointers = { draft: string; live: string | null };
type Outcome = { slug: string; revisionId: string; version: string };
type Profile = { profileId: string; templateId: string; code: string; manifestText: string; configText: string };
const hashOf = (data: object): string =>
    createHash("sha256").update(JSON.stringify(data)).digest("hex");

const selection = `SELECT s.id AS "storeId", s.name, s.slug, s.status, p.code AS "industryCode",
    f.version, f.draft_revision_id AS "draftRevisionId",
    f.live_revision_id AS "liveRevisionId", CAST(p.manifest AS TEXT) AS "manifestText", r.config,
    r.template_version_id AS "templateId"
    FROM stores s JOIN industry_profiles p ON p.id = s.industry_profile_id
    JOIN storefronts f ON f.store_id = s.id
    JOIN storefront_revisions r ON r.store_id = s.id AND r.id = f.draft_revision_id
    JOIN template_versions t ON t.id = r.template_version_id AND t.industry_profile_id = p.id
    WHERE s.owner_account_id = ? AND s.id = ? AND t.renderable = TRUE`;

const profiles = `SELECT p.id AS "profileId", p.code, t.id AS "templateId",
    CAST(p.manifest AS TEXT) AS "manifestText", CAST(t.default_config AS TEXT) AS "configText"
    FROM industry_profiles p JOIN template_versions t ON t.industry_profile_id = p.id
    WHERE p.version = 1 AND t.version = 1 AND t.config_schema_version = 1
    AND p.selectable = TRUE AND t.selectable = TRUE AND t.renderable = TRUE`;

const categoryNames = (manifestText: string): string[] =>
    industryManifest.parse(JSON.parse(manifestText)).categories.map(({ name }) => name);

const replay = (row: Existing, hash: string): Created => {
    if (row.requestHash !== hash) throw new RequestProblem(409, "IDEMPOTENCY_CONFLICT");
    return { storeId: row.storeId, draftRevisionId: row.draftRevisionId, version: row.version };
};

export class StudioRepository {
    constructor(private readonly persistence: V2Persistence) {}

    private select<T extends object>(sql: string, replacements: unknown[], transaction?: Transaction): Promise<T[]> {
        return this.persistence.sequelize.query<T>(sql, { type: QueryTypes.SELECT, replacements, transaction });
    }

    private async insert(sql: string, replacements: unknown[], transaction: Transaction): Promise<void> {
        await this.persistence.sequelize.query(sql, { replacements, transaction, type: QueryTypes.INSERT });
    }

    private async lastId(transaction: Transaction): Promise<string> {
        // Preserve BIGINT precision. lastval() is scoped to this transaction's connection.
        const [row] = await this.select<{ id: string }>("SELECT CAST(lastval() AS TEXT) AS id", [], transaction);
        return row.id;
    }

    async industries() {
        const rows = await this.select<Profile>(profiles + " ORDER BY p.id", []);
        return rows.map((row) => ({
            code: industryCode.parse(row.code), label: industryManifest.parse(JSON.parse(row.manifestText)).label,
            categories: categoryNames(row.manifestText),
        }));
    }

    /** The shops an account owns or works in. It only names them: every request to a shop checks the rights again. */
    list(actor: string) {
        return this.select<Summary & { role: string }>(`WITH jobs AS (
                SELECT g.store_id, MIN(r.code) AS role FROM account_roles g JOIN roles r ON r.id = g.role_id
                JOIN employees e ON e.account_id = g.account_id AND e.store_id = g.store_id
                WHERE g.account_id = ? AND e.status = 'active' AND r.code <> 'CUSTOMER' GROUP BY g.store_id
            ), mine AS (
                SELECT id, '${STORE_OWNER_ROLE}' AS role FROM stores WHERE owner_account_id = ?
                UNION ALL
                SELECT s.id, jobs.role FROM jobs JOIN stores s ON s.id = jobs.store_id WHERE s.owner_account_id IS DISTINCT FROM ?
            ) SELECT s.id AS "storeId", s.slug, s.name, s.status, p.code AS "industryCode", mine.role
            FROM mine JOIN stores s ON s.id = mine.id JOIN industry_profiles p ON p.id = s.industry_profile_id
            ORDER BY s.id DESC`, [actor, actor, actor]);
    }

    private async owned(actor: string, storeId: string, transaction?: Transaction) {
        const [row] = await this.select<Draft>(selection + (transaction ? " FOR NO KEY UPDATE OF s, f" : ""), [actor, storeId], transaction);
        if (!row) throw new RequestProblem(404, "STORE_NOT_FOUND");
        if (row.status !== "active") throw new RequestProblem(403, "STORE_SUSPENDED");
        return row;
    }

    /** Before multipart parsing, and again under the same locks as a draft save. */
    async checkEditor(actor: string, storeId: string): Promise<void> {
        await this.transaction(actor, tx => this.owned(actor, storeId, tx));
    }

    photos(actor: string, storeId: string) {
        return this.transaction(actor, async tx => {
            await this.owned(actor, storeId, tx);
            return this.select<ShopPhoto>("SELECT id, url FROM store_assets WHERE store_id = ? ORDER BY id DESC", [storeId], tx);
        });
    }

    deletePhoto(actor: string, storeId: string, assetId: string) {
        return this.transaction(actor, async tx => {
            const shop = await this.owned(actor, storeId, tx);
            const [asset] = await this.select<{ key: string }>(
                "DELETE FROM store_assets WHERE store_id = ? AND id = ? RETURNING provider_key AS key", [storeId, assetId], tx);
            if (!asset) return null;

            // The shop lock also serializes draft saves and candidate creation. A conflict rolls back the delete.
            const reference = JSON.stringify({ home: [{ imageAssetId: assetId }] });
            const [used] = await this.select(`SELECT 1 FROM storefront_revisions WHERE store_id = ? AND config @> ?::jsonb
                UNION ALL
                SELECT 1 FROM design_candidates c
                JOIN design_sessions d ON d.store_id = c.store_id AND d.id = c.session_id
                WHERE c.store_id = ? AND d.owner_account_id = ? AND d.base_version = ?
                    AND d.status = 'open' AND d.expires_at > statement_timestamp() AND c.config @> ?::jsonb
                LIMIT 1`, [storeId, reference, storeId, actor, shop.version, reference], tx);
            if (used) throw new RequestProblem(409, "PHOTO_IN_USE");

            await this.insert(`INSERT INTO outbox_events
                (store_id, event_id, event_type, aggregate_type, aggregate_id, payload, occurred_at, created_at, updated_at)
                VALUES (?, ?, 'catalog.shop.media_cleanup_requested', 'shop_photo', ?, '{}', statement_timestamp(), statement_timestamp(), statement_timestamp())`,
            [storeId, randomUUID(), asset.key], tx);
            return null;
        });
    }

    async reservePhoto({ actor, storeId, key, hash, publicId }: PhotoCommand) {
        return this.transaction<"reserved" | "waiting" | ShopPhoto>(actor, async tx => {
            await this.owned(actor, storeId, tx);
            const [sent] = await this.select<{ id: string | null; url: string | null; hash: string }>(`SELECT a.id, a.url, c.request_hash AS hash
                FROM store_commands c LEFT JOIN store_assets a ON a.store_id = c.store_id AND a.id::text = c.result_ref
                WHERE c.store_id = ? AND c.actor_account_id = ? AND c.action = 'photo' AND c.command_key = ?`, [storeId, actor, key], tx);
            if (sent) {
                if (sent.hash !== hash) throw new RequestProblem(409, "IDEMPOTENCY_CONFLICT");
                if (!sent.id || !sent.url) throw new RequestProblem(409, "PHOTO_DELETED");
                return { id: sent.id, url: sent.url };
            }
            // Count unexpired reservations as well as completed photos. The worker owns expired ones.
            const pending = await this.select<{ command: string; hash: string }>(`SELECT payload->>'command' AS command, payload->>'hash' AS hash
                FROM outbox_events WHERE store_id = ? AND event_type = 'catalog.shop.media_upload_reserved'
                AND published_at IS NULL AND last_error IS NULL AND created_at >= statement_timestamp() - INTERVAL '5 MINUTE'`, [storeId], tx);
            const command = hashOf({ actor, key });
            const prior = pending.find(item => item.command === command);
            if (prior) {
                if (prior.hash !== hash) throw new RequestProblem(409, "IDEMPOTENCY_CONFLICT");
                return "waiting";
            }
            const [used] = await this.select<{ total: number }>("SELECT count(*)::int AS total FROM store_assets WHERE store_id = ?", [storeId], tx);
            if (used.total + pending.length >= photoLimit) throw new RequestProblem(409, "PHOTO_LIMIT");
            await this.insert(`INSERT INTO outbox_events
                (store_id, event_id, event_type, aggregate_type, aggregate_id, payload, occurred_at, created_at, updated_at)
                VALUES (?, ?, 'catalog.shop.media_upload_reserved', 'shop_photo', ?, ?, statement_timestamp(), statement_timestamp(), statement_timestamp())`,
            [storeId, randomUUID(), publicId, JSON.stringify({ command, hash })], tx);
            return "reserved";
        });
    }

    async abandonPhoto({ storeId, publicId }: PhotoCommand) {
        // Free the slot immediately, retaining the cleanup job even on an ambiguous provider failure.
        await this.persistence.sequelize.query(`UPDATE outbox_events SET last_error = 'upload_failed', updated_at = statement_timestamp()
            WHERE store_id = ? AND aggregate_id = ? AND event_type = 'catalog.shop.media_upload_reserved' AND published_at IS NULL`,
        { replacements: [storeId, publicId] });
    }

    finishPhoto({ actor, storeId, key, hash, publicId }: PhotoCommand, url: string) {
        return this.transaction(actor, async tx => {
            await this.owned(actor, storeId, tx);
            const [claim] = await this.select(`UPDATE outbox_events SET published_at = statement_timestamp(), updated_at = statement_timestamp()
                WHERE store_id = ? AND aggregate_id = ? AND event_type = 'catalog.shop.media_upload_reserved'
                AND published_at IS NULL AND attempts = 0 AND locked_at IS NULL AND last_error IS NULL
                AND created_at >= statement_timestamp() - INTERVAL '5 MINUTE' RETURNING id`, [storeId, publicId], tx);
            if (!claim) throw new RequestProblem(409, "PHOTO_EXPIRED");
            await this.insert("INSERT INTO store_assets (store_id, provider_key, url, created_at) VALUES (?, ?, ?, statement_timestamp())",
                [storeId, publicId, url], tx);
            const id = await this.lastId(tx);
            await this.insert(`INSERT INTO store_commands (store_id, actor_account_id, action, command_key, request_hash, result_ref, created_at)
                VALUES (?, ?, 'photo', ?, ?, ?, statement_timestamp())`, [storeId, actor, key, hash, id], tx);
            return { id, url };
        });
    }

    /** What still has to happen before customers can visit. Empty means the shop can open. */
    private async todo({ storeId, industryCode: solution, config }: Pick<Draft, "storeId" | "industryCode" | "config">, tx?: Transaction): Promise<ProblemDetail[]> {
        const [found] = await this.select<{ pickup: boolean; stocked: boolean }>(`SELECT
            EXISTS (SELECT 1 FROM branches WHERE store_id = ? AND pickup_enabled) AS pickup,
            EXISTS (SELECT 1 FROM products p JOIN product_variants v ON v.store_id = p.store_id AND v.product_id = p.id
                WHERE p.store_id = ? AND p.status = 'active' AND v.status = 'active' AND ${inStock("v", false)}) AS stocked`, [storeId, storeId], tx);
        const page = readPage(solution, config);
        return [
            ...(found.pickup ? [] : [{ code: "PICKUP_BRANCH", path: [] }]),
            ...(found.stocked ? [] : [{ code: "STOCKED_PRODUCT", path: [] }]),
            ...(page ? (await this.missing(storeId, pageReferences(page), tx)).map(({ path }) => ({ code: "MISSING_REFERENCE", path }))
                : [{ code: "UNREADABLE_PAGE", path: [] }]),
        ];
    }

    /** The references of a page that lead nowhere in this shop. */
    async missing(storeId: string, references: PageReference[], tx?: Transaction): Promise<PageReference[]> {
        const ids = (of: PageReference["of"]) => references.filter((reference) => reference.of === of).map(({ id }) => id);
        const known = new Set<string>();
        for (const [of, table] of [["category", "categories"], ["product", "products"], ["asset", "store_assets"]] as const) {
            if (ids(of).length === 0) continue;
            for (const { id } of await this.select<{ id: string }>(`SELECT id FROM ${table} WHERE store_id = ? AND id IN (?)`, [storeId, ids(of)], tx)) known.add(`${of}:${id}`);
        }
        return references.filter(({ of, id }) => !known.has(`${of}:${id}`));
    }

    async read(actor: string, storeId: string) {
        const { config, manifestText, templateId: _privateId, ...shop } = await this.owned(actor, storeId);
        const { industryCode: solution, name } = shop;
        const page = readPage(solution, config) ?? plainPage(solution, name);
        const hero = page.home.find((block) => block.type === "hero");
        const arrange = (layout: "hero" | "categories" | "list") => {
            const preset = presetConfig(solution, { layout, palette: page.palette, headline: hero?.title ?? name });
            const opening = preset.home.find(block => block.type === "hero");
            if (opening?.style === "photo" && hero?.imageAssetId) {
                opening.imageAssetId = hero.imageAssetId;
                if (hero.imageAlt) opening.imageAlt = hero.imageAlt;
            }
            return { ...preset, fontPair: page.fontPair };
        };
        const [todo, history] = await Promise.all([this.todo({ ...shop, config }), this.select<{ revisionId: string; source: string; createdAt: Date }>(
            `SELECT id AS "revisionId", source, created_at AS "createdAt" FROM storefront_revisions WHERE store_id = ? ORDER BY id DESC LIMIT 20`, [storeId])]);
        return { ...shop, config: page, arrangements: { hero: arrange("hero"), categories: arrange("categories"), list: arrange("list") },
            categories: categoryNames(manifestText), ...pageChoices(solution), todo, history };
    }

    private async revision(storeId: string, revisionId: string, tx?: Transaction): Promise<Revision> {
        const [revision] = await this.select<Revision>(`SELECT config, template_version_id AS "templateId" FROM storefront_revisions
            WHERE store_id = ? AND id = ?`, [storeId, revisionId], tx);
        if (!revision) throw new RequestProblem(404, "REVISION_NOT_FOUND");
        return revision;
    }

    /** One saved page as customers would see it, for the owner only. */
    async preview(actor: string, storeId: string, revisionId: string) {
        const { industryCode: solution, name, slug } = await this.owned(actor, storeId);
        const { config } = await this.revision(storeId, revisionId);
        return { revisionId, name, slug, industryCode: solution, page: await withPageImages(this.persistence, storeId, readPage(solution, config) ?? plainPage(solution, name)) };
    }

    private transaction<T>(actor: string, work: (transaction: Transaction) => Promise<T>) {
        return retryV2Transaction(() => this.persistence.inTransaction(async (transaction) => {
            // Serialize concurrent retries and re-check the principal at write time.
            const [account] = await this.select<{ id: string }>(`SELECT id FROM accounts WHERE id = ?
                AND status = 'active' AND email_verified_at IS NOT NULL FOR UPDATE`, [actor], transaction);
            if (!account) throw new RequestProblem(403, "VERIFIED_ACCOUNT_REQUIRED");
            return work(transaction);
        }));
    }

    private async record(actor: string, action: string, key: string, hash: string, result: Created, tx: Transaction) {
        await this.log({ actor, action, key, hash, storeId: result.storeId, revisionId: result.draftRevisionId, version: result.version }, tx);
        return result;
    }

    private log(command: { actor: string; action: string; key: string; hash: string; storeId: string; revisionId: string | null; version: string | null; reason?: string }, tx: Transaction) {
        return this.insert(`INSERT INTO store_commands
            (store_id, actor_account_id, action, command_key, request_hash, revision_id, version_after, reason_code, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, statement_timestamp())`,
        [command.storeId, command.actor, command.action, command.key, command.hash, command.revisionId, command.version, command.reason ?? null], tx);
    }

    private announce(type: string, storeId: string, tx: Transaction, revisionId?: string) {
        return this.insert(`INSERT INTO outbox_events
            (event_id, event_type, aggregate_type, aggregate_id, store_id, payload, occurred_at, created_at, updated_at)
            VALUES (?, ?, 'store', ?, ?, ?, statement_timestamp(), statement_timestamp(), statement_timestamp())`,
        [randomUUID(), type, storeId, storeId, JSON.stringify({ storeId, ...(revisionId && { revisionId }), schemaVersion: 1 })], tx);
    }

    private async sent(command: { storeId: string; actor: string; action: string; key: string; hash: string }, tx: Transaction) {
        const [row] = await this.select<{ requestHash: string; revisionId: string; version: string }>(`SELECT request_hash AS "requestHash",
            revision_id AS "revisionId", version_after AS version FROM store_commands
            WHERE store_id = ? AND actor_account_id = ? AND action = ? AND command_key = ?`,
        [command.storeId, command.actor, command.action, command.key], tx);
        if (row && row.requestHash !== command.hash) throw new RequestProblem(409, "IDEMPOTENCY_CONFLICT");
        return row;
    }

    /**
     * Changes which page is the draft or the live one. The rights, the version and every condition are checked under a lock
     * on the shop, and a command that arrives twice answers what it did the first time.
     */
    private change(actor: string, storeId: string, action: "save" | "publish" | "unpublish" | "restore" | "design", key: string,
        input: { expectedVersion: string }, apply: (current: Draft, tx: Transaction) => Promise<Pointers>): Promise<Outcome> {
        const command = { actor, storeId, action, key, hash: hashOf(input) };
        return this.transaction(actor, async (tx) => {
            const current = await this.owned(actor, storeId, tx);
            const before = await this.sent(command, tx);
            if (before) return { slug: current.slug, revisionId: before.revisionId, version: before.version };
            if (current.version !== input.expectedVersion) throw new RequestProblem(409, "STALE_DRAFT");
            const { draft, live } = await apply(current, tx);
            const version = String(BigInt(current.version) + 1n);
            await this.persistence.sequelize.query(`UPDATE storefronts SET draft_revision_id = ?, live_revision_id = ?, version = ?,
                updated_at = statement_timestamp() WHERE store_id = ?`, { transaction: tx, replacements: [draft, live, version, storeId] });
            if (action === "publish" || action === "unpublish") await this.announce(`storefront.${action}ed`, storeId, tx, live ?? undefined);
            await this.log({ ...command, revisionId: draft, version }, tx);
            return { slug: current.slug, revisionId: draft, version };
        });
    }

    private async addRevision(storeId: string, actor: string, revision: { templateId: string; parent: string; source: "manual" | "restore" | "agent"; config: unknown }, tx: Transaction): Promise<string> {
        await this.insert(`INSERT INTO storefront_revisions
            (store_id, industry_profile_id, template_version_id, parent_revision_id, source, config, created_by_account_id, created_at)
            SELECT id, industry_profile_id, ?, ?, ?, ?, ?, statement_timestamp() FROM stores WHERE id = ?`,
        [revision.templateId, revision.parent, revision.source, JSON.stringify(revision.config), actor, storeId], tx);
        return this.lastId(tx);
    }

    private async startDraft(storeId: string, profile: Profile, actor: string, tx: Transaction): Promise<string> {
        const config = draftConfig.parse(JSON.parse(profile.configText));
        await this.insert(`INSERT INTO storefront_revisions
            (store_id, industry_profile_id, template_version_id, source, config, created_by_account_id, created_at)
            VALUES (?, ?, ?, 'initial', ?, ?, statement_timestamp())`,
        [storeId, profile.profileId, profile.templateId, JSON.stringify(config), actor], tx);
        const draftRevisionId = await this.lastId(tx);
        await this.insert(`INSERT INTO storefronts (store_id, draft_revision_id, updated_at)
            VALUES (?, ?, statement_timestamp())`, [storeId, draftRevisionId], tx);
        return draftRevisionId;
    }

    /** Operator command, never exposed over HTTP: gives the unowned legacy shop its owner and first draft. */
    claimLegacy(actor: string) {
        return this.transaction(actor, async (tx) => {
            const [shop] = await this.select<{ id: string; profileId: string }>(`UPDATE stores
                SET owner_account_id = ?, updated_at = statement_timestamp()
                WHERE slug = ? AND owner_account_id IS NULL
                RETURNING id, industry_profile_id AS "profileId"`, [actor, LEGACY_STORE_SLUG], tx);
            if (!shop) throw new RequestProblem(409, "STORE_ALREADY_OWNED");
            const [profile] = await this.select<Profile>(profiles + " AND p.id = ?", [shop.profileId], tx);
            if (!profile) throw new RequestProblem(409, "SOLUTION_UNAVAILABLE");
            const draftRevisionId = await this.startDraft(shop.id, profile, actor, tx);
            return this.record(actor, "claim", "claim", hashOf({ claim: shop.id }),
                { storeId: shop.id, draftRevisionId, version: "1" }, tx);
        });
    }

    /** Fills an empty shop with the groups of its solution. Each one names the product form its goods use. */
    private async startCategories(storeId: string, solution: Profile, tx: Transaction): Promise<void> {
        // A solution closed to new shops still describes its goods inside a general shop.
        const forms = new Map((await this.select<{ code: string; id: string }>("SELECT code, id FROM industry_profiles WHERE version = 1", [], tx))
            .map(({ code, id }) => [code, id]));
        await insertStarterCategories(this.persistence, { storeId },
            industryManifest.parse(JSON.parse(solution.manifestText)).categories
                .map(({ name, profile }) => ({ name, profileId: forms.get(profile)! })), tx);
    }

    async create(actor: string, key: string, input: NewShop): Promise<Opened> {
        const hash = hashOf(input);
        return this.transaction(actor, async (tx) => {
            const [existing] = await this.select<Existing & { status: string }>(`SELECT s.id AS "storeId", s.status,
                s.creation_hash AS "requestHash", c.revision_id AS "draftRevisionId", c.version_after AS version
                FROM stores s JOIN store_commands c ON c.store_id = s.id AND c.actor_account_id = s.owner_account_id
                AND c.action = 'create' AND c.command_key = s.creation_key
                WHERE s.owner_account_id = ? AND s.creation_key = ?`, [actor, key], tx);
            if (existing) {
                if (existing.status !== "active") throw new RequestProblem(403, "STORE_SUSPENDED");
                return { ...replay(existing, hash), slug: input.slug };
            }
            const [profile] = await this.select<Profile>(profiles + " AND p.code = ? FOR SHARE", [input.industryCode], tx);
            if (!profile) throw new RequestProblem(409, "SOLUTION_UNAVAILABLE");
            try {
                await this.insert(`INSERT INTO stores
                    (owner_account_id, industry_profile_id, slug, name, creation_key, creation_hash, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, statement_timestamp(), statement_timestamp())`,
                [actor, profile.profileId, input.slug, input.name, key, hash], tx);
            } catch (error) {
                if (error instanceof UniqueConstraintError) throw new RequestProblem(409, "SLUG_TAKEN");
                throw error;
            }
            const storeId = await this.lastId(tx);
            await this.startCategories(storeId, profile, tx);
            const draftRevisionId = await this.startDraft(storeId, profile, actor, tx);
            await this.announce("store.created", storeId, tx);
            const receipt = await this.record(actor, "create", key, hash, { storeId, draftRevisionId, version: "1" }, tx);
            return { ...receipt, slug: input.slug };
        });
    }

    async save(actor: string, storeId: string, key: string, input: DraftEdit) {
        const { revisionId, version } = await this.change(actor, storeId, "save", key, input, async (current, tx) =>
            ({ draft: await this.write(actor, storeId, current, "manual", input.config, tx), live: current.liveRevisionId }));
        return { storeId, draftRevisionId: revisionId, version };
    }

    /**
     * Makes a page of the store assistant the draft, as saving by hand does. `design` finds that page and closes its session
     * in the same transaction.
     */
    async adopt(actor: string, storeId: string, key: string, input: { expectedVersion: string; candidateId: string; sessionId: string }, design: {
        find: (tx: Transaction) => Promise<unknown>; close: (revisionId: string, tx: Transaction) => Promise<void>;
    }) {
        const { revisionId, version } = await this.change(actor, storeId, "design", key, input, async (current, tx) => {
            const draft = await this.write(actor, storeId, current, "agent", await design.find(tx), tx);
            await design.close(draft, tx);
            return { draft, live: current.liveRevisionId };
        });
        return { storeId, draftRevisionId: revisionId, version };
    }

    private async write(actor: string, storeId: string, current: Draft, source: "manual" | "agent", config: unknown, tx: Transaction): Promise<string> {
        const page = storefrontConfig(current.industryCode).safeParse(config);
        const inConfig = (details: readonly ProblemDetail[]) => invalidInput(details.map(({ path, code }) => ({ path: ["config", ...path], code })));
        if (!page.success) throw inConfig(problemDetails(page.error));
        const missing = await this.missing(storeId, pageReferences(page.data), tx);
        if (missing.length > 0) throw inConfig(missing.map(({ path }) => ({ path, code: "not_in_shop" })));
        return this.addRevision(storeId, actor, { templateId: current.templateId, parent: current.draftRevisionId, source, config: page.data }, tx);
    }

    async publish(actor: string, storeId: string, key: string, input: RevisionChoice) {
        const { revisionId, version, slug } = await this.change(actor, storeId, "publish", key, input, async (current, tx) => {
            // The home page of happyshop is part of the web app, so a page published here would never be seen.
            if (current.slug === LEGACY_STORE_SLUG) throw new RequestProblem(409, "OWN_PAGE");
            if (current.draftRevisionId !== input.revisionId) throw new RequestProblem(409, "STALE_DRAFT");
            const todo = await this.todo(current, tx);
            if (todo.length > 0) throw new RequestProblem(409, "NOT_READY", todo);
            return { draft: input.revisionId, live: input.revisionId };
        });
        return { storeId, slug, liveRevisionId: revisionId, version };
    }

    async unpublish(actor: string, storeId: string, key: string, input: { expectedVersion: string }) {
        const { version } = await this.change(actor, storeId, "unpublish", key, input, async ({ draftRevisionId }) => ({ draft: draftRevisionId, live: null }));
        return { storeId, version };
    }

    /** Copies an old page into a new draft. What it points to may be gone by now, and the list of things to do says so. */
    async restore(actor: string, storeId: string, key: string, input: RevisionChoice) {
        const { revisionId, version } = await this.change(actor, storeId, "restore", key, input, async (current, tx) => {
            const { config, templateId } = await this.revision(storeId, input.revisionId, tx);
            const draft = await this.addRevision(storeId, actor, { templateId, parent: input.revisionId, source: "restore", config: readPage(current.industryCode, config) ?? config }, tx);
            return { draft, live: current.liveRevisionId };
        });
        return { storeId, draftRevisionId: revisionId, version };
    }

    /** The platform stops or readmits a shop. Stopping also takes its page down, so its owner has to publish it again. */
    setStatus(admin: string, storeId: string, action: "suspend" | "resume", key: string, { reason }: StatusChange) {
        const command = { actor: admin, storeId, action, key, hash: hashOf({ reason }) };
        const status = action === "suspend" ? "suspended" : "active";
        return this.transaction(admin, async (tx) => {
            const [shop] = await this.select<{ status: string }>("SELECT status FROM stores WHERE id = ? FOR NO KEY UPDATE", [storeId], tx);
            if (!shop) throw new RequestProblem(404, "STORE_NOT_FOUND");
            if (!(await this.sent(command, tx)) && shop.status !== status) {
                await this.select("UPDATE stores SET status = ?, updated_at = statement_timestamp() WHERE id = ? RETURNING id", [status, storeId], tx);
                if (action === "suspend") await this.select(`UPDATE storefronts SET live_revision_id = NULL, version = version + 1, updated_at = statement_timestamp()
                    WHERE store_id = ? RETURNING store_id`, [storeId], tx);
                await this.log({ ...command, revisionId: null, version: null, reason }, tx);
                await this.announce(action === "suspend" ? "store.suspended" : "store.resumed", storeId, tx);
                shop.status = status;
            }
            const [page] = await this.select<{ version: string }>("SELECT version FROM storefronts WHERE store_id = ?", [storeId], tx);
            return { storeId, status: shop.status, version: page?.version ?? null };
        });
    }
}
