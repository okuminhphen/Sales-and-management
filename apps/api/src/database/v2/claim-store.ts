import { resolve } from "node:path";
import { QueryTypes } from "sequelize";
import { fileURLToPath } from "node:url";
import { env } from "../../config/env.js";
import { bcryptPasswordHasher } from "../../modules/identity-access/application/password-hasher.js";
import { LEGACY_STORE_SLUG } from "../../modules/stores/persistence/legacy-store.js";
import { StudioRepository } from "../../modules/stores/persistence/studio.repository.js";
import { createV2Sequelize } from "./connection.js";
import { createSalesV2Persistence } from "./models.js";
import type { V2Persistence } from "./persistence.js";

export type StoreOwnerCredentials = { email: string; password: string };

/** The role of everyone who signs up. Without it the owner cannot sign in to the storefront, where the list of shops is. */
const letBuy = (persistence: V2Persistence, accountId: string) => persistence.sequelize.query(
    `INSERT INTO account_roles (account_id, role_id, scope_type, scope_key, assigned_at)
     SELECT ?, id, 'global', 'GLOBAL', statement_timestamp() FROM roles WHERE code = 'CUSTOMER'
     ON CONFLICT (account_id, role_id, scope_key) DO NOTHING`,
    { replacements: [accountId], type: QueryTypes.INSERT });

/**
 * Names the owner of happyshop, the shop that migration 0008 created without one. The operator runs this
 * once. It never changes an existing owner or password, so repeating it is safe.
 */
export const claimHappyShop = async (
    persistence: V2Persistence,
    credentials: StoreOwnerCredentials,
): Promise<{ storeId: string; accountId: string; accountCreated: boolean }> => {
    const email = credentials.email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error("Claiming happyshop requires a valid STORE_OWNER_EMAIL.");
    const select = <T extends object>(sql: string, replacements: string[]) =>
        persistence.sequelize.query<T>(sql, { type: QueryTypes.SELECT, replacements });

    const [shop] = await select<{ id: string; owner: string | null }>(
        "SELECT id, owner_account_id AS owner FROM stores WHERE slug = ?", [LEGACY_STORE_SLUG]);
    if (!shop) throw new Error("happyshop does not exist. Run the database migrations first.");
    const [existing] = await select<{ id: string; admin: boolean }>(`SELECT a.id, EXISTS (
            SELECT 1 FROM account_roles ar JOIN roles r ON r.id = ar.role_id
            WHERE ar.account_id = a.id AND r.code = 'SUPER_ADMIN') AS admin
        FROM accounts a WHERE a.email = ?`, [email]);
    if (existing?.admin) throw new Error("The platform admin cannot own a shop. Use a separate account.");
    if (shop.owner !== null) {
        if (shop.owner !== existing?.id) throw new Error("happyshop already has an owner.");
        await letBuy(persistence, shop.owner);
        return { storeId: shop.id, accountId: shop.owner, accountCreated: false };
    }

    let accountId = existing?.id;
    if (!accountId) {
        if (credentials.password.length < 12) {
            throw new Error("Claiming happyshop requires STORE_OWNER_PASSWORD with at least 12 characters.");
        }
        [{ id: accountId }] = await select<{ id: string }>(`INSERT INTO accounts
            (email, password_hash, status, email_verified_at, created_at, updated_at)
            VALUES (?, ?, 'active', statement_timestamp(), statement_timestamp(), statement_timestamp()) RETURNING id`,
        [email, await bcryptPasswordHasher.hash(credentials.password)]);
    }
    await new StudioRepository(persistence).claimLegacy(accountId);
    await letBuy(persistence, accountId);
    return { storeId: shop.id, accountId, accountCreated: !existing };
};

const run = async (): Promise<void> => {
    const sequelize = createV2Sequelize();
    try {
        const result = await claimHappyShop(createSalesV2Persistence(sequelize), {
            email: env.STORE_OWNER_EMAIL ?? "", password: env.STORE_OWNER_PASSWORD ?? "",
        });
        console.log(result.accountCreated
            ? "Created the owner account and assigned happyshop to it."
            : "happyshop belongs to the existing account. Its password was not changed.");
    } finally {
        await sequelize.close();
    }
};

if (process.argv[1] && resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1])) {
    run().catch((error: unknown) => {
        console.error(error instanceof Error ? error.message : error);
        process.exitCode = 1;
    });
}
