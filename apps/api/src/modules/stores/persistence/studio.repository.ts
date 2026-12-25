import { createHash, randomUUID } from "node:crypto";
import { QueryTypes, type Transaction, UniqueConstraintError } from "sequelize";
import type { V2Persistence } from "../../../database/v2/persistence.js";
import { retryV2Transaction } from "../../../database/v2/transaction-retry.js";
import { insertStarterCategories } from "../../catalog/persistence/catalog-category-command-v2.repository.js";
import { STORE_OWNER_ROLE } from "../../identity-access/application/access-context.js";
import { LEGACY_STORE_SLUG } from "./legacy-store.js";
import { draftConfig, industryCode, industryManifest, StudioError,
    type NewShop, type DraftEdit } from "../application/studio.contract.js";

type Created = { storeId: string; draftRevisionId: string; version: string };
type Existing = Created & { requestHash: string };
type Opened = Created & { slug: string };
type Summary = { storeId: string; name: string; slug: string; industryCode: string; status: string };
type Draft = Summary & Created & { configText: string; templateId: string; manifestText: string };
type Profile = { profileId: string; templateId: string; code: string; manifestText: string; configText: string };
const hashOf = (data: NewShop | DraftEdit | { claim: string }): string =>
    createHash("sha256").update(JSON.stringify(data)).digest("hex");

const selection = `SELECT s.id AS "storeId", s.name, s.slug, s.status, p.code AS "industryCode",
    f.version, f.draft_revision_id AS "draftRevisionId",
    CAST(p.manifest AS TEXT) AS "manifestText", CAST(r.config AS TEXT) AS "configText",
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
    if (row.requestHash !== hash) throw new StudioError(409, "IDEMPOTENCY_CONFLICT");
    return { storeId: row.storeId, draftRevisionId: row.draftRevisionId, version: row.version };
};

export class StudioRepository {
    constructor(private readonly persistence: V2Persistence) {}

    private select<T extends object>(sql: string, replacements: string[], transaction?: Transaction): Promise<T[]> {
        return this.persistence.sequelize.query<T>(sql, { type: QueryTypes.SELECT, replacements, transaction });
    }

    private async insert(sql: string, replacements: string[], transaction: Transaction): Promise<void> {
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
        const [row] = await this.select<Draft>(selection + (transaction ? " FOR UPDATE" : ""), [actor, storeId], transaction);
        if (!row) throw new StudioError(404, "STORE_NOT_FOUND");
        if (row.status !== "active") throw new StudioError(403, "STORE_SUSPENDED");
        return row;
    }

    async read(actor: string, storeId: string) {
        const { configText, manifestText, templateId: _privateId, ...shop } = await this.owned(actor, storeId);
        return { ...shop, config: draftConfig.parse(JSON.parse(configText)),
            categories: categoryNames(manifestText) };
    }

    private transaction<T extends Created>(actor: string, work: (transaction: Transaction) => Promise<T>) {
        return retryV2Transaction(() => this.persistence.inTransaction(async (transaction) => {
            // Serialize concurrent retries and re-check the principal at write time.
            const [account] = await this.select<{ id: string }>(`SELECT id FROM accounts WHERE id = ?
                AND status = 'active' AND email_verified_at IS NOT NULL FOR UPDATE`, [actor], transaction);
            if (!account) throw new StudioError(403, "VERIFIED_ACCOUNT_REQUIRED");
            return work(transaction);
        }));
    }

    private async record(actor: string, action: string, key: string, hash: string, result: Created, tx: Transaction) {
        await this.insert(`INSERT INTO store_commands
            (store_id, actor_account_id, action, command_key, request_hash, revision_id, version_after, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, statement_timestamp())`,
        [result.storeId, actor, action, key, hash, result.draftRevisionId, result.version], tx);
        return result;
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
            if (!shop) throw new StudioError(409, "STORE_ALREADY_OWNED");
            const [profile] = await this.select<Profile>(profiles + " AND p.id = ?", [shop.profileId], tx);
            if (!profile) throw new StudioError(409, "SOLUTION_UNAVAILABLE");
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
                if (existing.status !== "active") throw new StudioError(403, "STORE_SUSPENDED");
                return { ...replay(existing, hash), slug: input.slug };
            }
            const [profile] = await this.select<Profile>(profiles + " AND p.code = ? FOR SHARE", [input.industryCode], tx);
            if (!profile) throw new StudioError(409, "SOLUTION_UNAVAILABLE");
            try {
                await this.insert(`INSERT INTO stores
                    (owner_account_id, industry_profile_id, slug, name, creation_key, creation_hash, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, statement_timestamp(), statement_timestamp())`,
                [actor, profile.profileId, input.slug, input.name, key, hash], tx);
            } catch (error) {
                if (error instanceof UniqueConstraintError) throw new StudioError(409, "SLUG_TAKEN");
                throw error;
            }
            const storeId = await this.lastId(tx);
            await this.startCategories(storeId, profile, tx);
            const draftRevisionId = await this.startDraft(storeId, profile, actor, tx);
            await this.insert(`INSERT INTO outbox_events
                (event_id, event_type, aggregate_type, aggregate_id, store_id, payload, occurred_at, created_at, updated_at)
                VALUES (?, 'store.created', 'store', ?, ?, ?, statement_timestamp(), statement_timestamp(), statement_timestamp())`,
            [randomUUID(), storeId, storeId, JSON.stringify({ storeId, schemaVersion: 1 })], tx);
            const receipt = await this.record(actor, "create", key, hash, { storeId, draftRevisionId, version: "1" }, tx);
            return { ...receipt, slug: input.slug };
        });
    }

    save(actor: string, storeId: string, key: string, input: DraftEdit) {
        const hash = hashOf(input);
        return this.transaction(actor, async (tx) => {
            const current = await this.owned(actor, storeId, tx);
            const [existing] = await this.select<Existing>(`SELECT store_id AS "storeId", request_hash AS "requestHash",
                revision_id AS "draftRevisionId", version_after AS version FROM store_commands
                WHERE store_id = ? AND actor_account_id = ? AND action = 'save' AND command_key = ?`,
            [storeId, actor, key], tx);
            if (existing) return replay(existing, hash);
            if (current.version !== input.expectedVersion) throw new StudioError(409, "STALE_DRAFT");
            await this.insert(`INSERT INTO storefront_revisions
                (store_id, industry_profile_id, template_version_id, parent_revision_id, source, config, created_by_account_id, created_at)
                SELECT id, industry_profile_id, ?, ?, 'manual', ?, ?, statement_timestamp()
                FROM stores WHERE id = ? AND owner_account_id = ?`,
            [current.templateId, current.draftRevisionId, JSON.stringify(input.config), actor, storeId, actor], tx);
            const draftRevisionId = await this.lastId(tx);
            const [, changed] = await this.persistence.sequelize.query(`UPDATE storefronts
                SET draft_revision_id = ?, version = version + 1, updated_at = statement_timestamp()
                WHERE store_id = ? AND version = ?`, {
                type: QueryTypes.UPDATE, transaction: tx, replacements: [draftRevisionId, storeId, current.version],
            });
            if (changed !== 1) throw new StudioError(409, "STALE_DRAFT");
            return this.record(actor, "save", key, hash, {
                storeId, draftRevisionId, version: String(BigInt(current.version) + 1n),
            }, tx);
        });
    }
}
