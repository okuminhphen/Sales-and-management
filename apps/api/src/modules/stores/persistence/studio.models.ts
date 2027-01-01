import { DataTypes, type Sequelize } from "sequelize";
import { v2ModelOptions, type V2PersistenceModule } from "../../../database/v2/persistence.js";

const id = () => ({ type: DataTypes.BIGINT, allowNull: false, autoIncrement: true, primaryKey: true });
const big = (allowNull = false) => ({ type: DataTypes.BIGINT, allowNull });
const shopId = () => ({ ...big(), primaryKey: true });
const text = (length: number, allowNull = false) => ({ type: DataTypes.STRING(length), allowNull });
const timestamp = () => ({ type: DataTypes.DATE(3), allowNull: false });
const integer = () => ({ type: DataTypes.INTEGER, allowNull: false });
const flag = () => ({ type: DataTypes.BOOLEAN, allowNull: false });
const json = () => ({ type: DataTypes.JSON, allowNull: false });
const digest = () => ({ type: DataTypes.CHAR(64), allowNull: false });

// Store-owned joins use composite FKs. Do not use Sequelize's single-column eager joins for these paths.
export const createStudioModels = (sequelize: Sequelize): V2PersistenceModule => {
    const models = [
        sequelize.define("IndustryProfile", {
            id: id(), code: text(40), version: integer(), manifest: json(), selectable: flag(), created_at: timestamp(),
        }, v2ModelOptions("industry_profiles")),
        sequelize.define("TemplateVersion", {
            id: id(), industry_profile_id: big(), code: text(80), version: integer(), config_schema_version: integer(),
            default_config: json(), selectable: flag(), renderable: flag(), created_at: timestamp(),
        }, v2ModelOptions("template_versions")),
        sequelize.define("Store", {
            id: id(), owner_account_id: big(true), industry_profile_id: big(), slug: text(48), name: text(100),
            status: { type: DataTypes.ENUM("active", "suspended"), allowNull: false },
            creation_key: text(120), creation_hash: digest(),
            created_at: timestamp(), updated_at: timestamp(),
        }, v2ModelOptions("stores")),
        sequelize.define("ShopVisit", {
            store_id: shopId(), day: { type: DataTypes.DATEONLY, allowNull: false, primaryKey: true },
            step: { ...text(8), primaryKey: true }, hits: big(),
        }, v2ModelOptions("shop_visits")),
        sequelize.define("StoreAsset", {
            id: id(), store_id: shopId(), provider_key: text(255), url: text(2000), created_at: timestamp(),
        }, v2ModelOptions("store_assets")),
        sequelize.define("StorefrontRevision", {
            id: id(), store_id: shopId(), industry_profile_id: big(), template_version_id: big(),
            parent_revision_id: big(true), source: text(16), config: json(), created_by_account_id: big(),
            created_at: timestamp(),
        }, v2ModelOptions("storefront_revisions")),
        sequelize.define("Storefront", {
            store_id: shopId(), draft_revision_id: big(), live_revision_id: big(true),
            version: big(), updated_at: timestamp(),
        }, v2ModelOptions("storefronts")),
        sequelize.define("StoreCommand", {
            id: id(), store_id: shopId(), actor_account_id: big(), action: text(60), command_key: text(120),
            request_hash: digest(), revision_id: big(true), version_after: big(true), result_ref: text(100, true),
            reason_code: text(60, true), created_at: timestamp(),
        }, v2ModelOptions("store_commands")),
        sequelize.define("DesignSession", {
            id: id(), store_id: shopId(), owner_account_id: big(), base_revision_id: big(), base_version: big(), status: text(9),
            applied_revision_id: big(true), created_at: timestamp(), expires_at: timestamp(),
        }, v2ModelOptions("design_sessions")),
        sequelize.define("DesignRun", {
            id: id(), store_id: shopId(), session_id: big(), command_key: text(120), request_hash: digest(), kind: text(7),
            parent_candidate_id: big(true), words: text(2000, true), locked: json(), status: text(9), question: text(200, true),
            error_code: text(40, true), contract_version: integer(), model_ref: text(100, true), input_tokens: { ...integer(), allowNull: true },
            output_tokens: { ...integer(), allowNull: true }, lease_token: { ...digest(), type: DataTypes.CHAR(36), allowNull: true },
            deadline_at: timestamp(), created_at: timestamp(), finished_at: { ...timestamp(), allowNull: true },
        }, v2ModelOptions("design_runs")),
        sequelize.define("DesignCandidate", {
            id: id(), store_id: shopId(), session_id: big(), run_id: big(), parent_candidate_id: big(true), position: integer(),
            title: text(100), reason: text(500), tradeoff: text(500, true), recommended: flag(), changed: json(), config: json(), created_at: timestamp(),
        }, v2ModelOptions("design_candidates")),
    ];
    return {
        name: "store-studio", models: models.map((model) => ({ name: model.name, model })),
        associate: (registry) => {
            const link = (from: string, to: string, foreignKey: string, as: string) =>
                registry.get(from).belongsTo(registry.get(to), { foreignKey, as });
            link("TemplateVersion", "IndustryProfile", "industry_profile_id", "profile");
            link("Store", "IndustryProfile", "industry_profile_id", "profile");
            link("Store", "Account", "owner_account_id", "owner");
            link("StorefrontRevision", "Account", "created_by_account_id", "author");
            link("ShopVisit", "Store", "store_id", "store");
            link("StoreAsset", "Store", "store_id", "store");
            link("Storefront", "Store", "store_id", "store");
            link("StoreCommand", "Store", "store_id", "store");
            link("StoreCommand", "Account", "actor_account_id", "actor");
            for (const table of ["DesignSession", "DesignRun", "DesignCandidate"]) link(table, "Store", "store_id", "store");
            link("DesignSession", "Account", "owner_account_id", "owner");
        },
    };
};
