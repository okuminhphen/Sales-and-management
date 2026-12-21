import type { QueryInterface } from "sequelize";

// Immutable M1a expansion. No reads or writes against the unscoped V2 catalog.
const tables = {
    industry_profiles: `
        id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        code VARCHAR(40) NOT NULL, version INT NOT NULL CHECK (version > 0),
        manifest JSON NOT NULL, selectable BOOLEAN NOT NULL,
        created_at TIMESTAMP(3) NOT NULL,
        UNIQUE KEY uq_industry_version (code, version)`,
    template_versions: `
        id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        industry_profile_id BIGINT NOT NULL,
        code VARCHAR(80) NOT NULL, version INT NOT NULL CHECK (version > 0),
        config_schema_version INT NOT NULL, default_config JSON NOT NULL,
        selectable BOOLEAN NOT NULL, renderable BOOLEAN NOT NULL,
        created_at TIMESTAMP(3) NOT NULL,
        UNIQUE KEY uq_template_version (code, version),
        UNIQUE KEY uq_template_profile (industry_profile_id, id),
        FOREIGN KEY (industry_profile_id) REFERENCES industry_profiles(id)`,
    stores: `
        id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        owner_account_id BIGINT NOT NULL, industry_profile_id BIGINT NOT NULL,
        slug VARCHAR(48) NOT NULL UNIQUE, name VARCHAR(100) NOT NULL,
        status ENUM('active','suspended') NOT NULL DEFAULT 'active',
        creation_key VARCHAR(120) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        creation_hash CHAR(64) NOT NULL, vnpay_binding_ref VARCHAR(191) UNIQUE,
        created_at TIMESTAMP(3) NOT NULL, updated_at TIMESTAMP(3) NOT NULL,
        UNIQUE KEY uq_store_creation (owner_account_id, creation_key),
        UNIQUE KEY uq_store_profile (id, industry_profile_id),
        KEY idx_owner_store (owner_account_id, id),
        FOREIGN KEY (owner_account_id) REFERENCES accounts(id),
        FOREIGN KEY (industry_profile_id) REFERENCES industry_profiles(id)`,
    storefront_revisions: `
        id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        store_id BIGINT NOT NULL, industry_profile_id BIGINT NOT NULL,
        template_version_id BIGINT NOT NULL, parent_revision_id BIGINT,
        source VARCHAR(16) NOT NULL CHECK (source IN ('initial','manual','agent','restore','migration')),
        config JSON NOT NULL, created_by_account_id BIGINT NOT NULL,
        created_at TIMESTAMP(3) NOT NULL,
        UNIQUE KEY uq_revision_store (store_id, id),
        KEY idx_revision_timeline (store_id, created_at, id),
        FOREIGN KEY (store_id, industry_profile_id) REFERENCES stores(id, industry_profile_id),
        FOREIGN KEY (industry_profile_id, template_version_id) REFERENCES template_versions(industry_profile_id, id),
        FOREIGN KEY (store_id, parent_revision_id) REFERENCES storefront_revisions(store_id, id),
        FOREIGN KEY (created_by_account_id) REFERENCES accounts(id)`,
    storefronts: `
        store_id BIGINT NOT NULL PRIMARY KEY,
        draft_revision_id BIGINT NOT NULL, live_revision_id BIGINT,
        version BIGINT NOT NULL DEFAULT 1 CHECK (version > 0), updated_at TIMESTAMP(3) NOT NULL,
        FOREIGN KEY (store_id) REFERENCES stores(id),
        FOREIGN KEY (store_id, draft_revision_id) REFERENCES storefront_revisions(store_id, id),
        FOREIGN KEY (store_id, live_revision_id) REFERENCES storefront_revisions(store_id, id)`,
    store_commands: `
        id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        store_id BIGINT NOT NULL, actor_account_id BIGINT NOT NULL,
        action VARCHAR(60) NOT NULL, command_key VARCHAR(120) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        request_hash CHAR(64) NOT NULL, revision_id BIGINT, version_after BIGINT,
        result_ref VARCHAR(100), reason_code VARCHAR(60), created_at TIMESTAMP(3) NOT NULL,
        UNIQUE KEY uq_store_command_id (store_id, id),
        UNIQUE KEY uq_store_replay (store_id, actor_account_id, action, command_key),
        KEY idx_store_commands (store_id, created_at),
        FOREIGN KEY (store_id) REFERENCES stores(id),
        FOREIGN KEY (actor_account_id) REFERENCES accounts(id),
        FOREIGN KEY (store_id, revision_id) REFERENCES storefront_revisions(store_id, id)`,
};

const initial = [
    ["fashion", "Thời trang & phụ kiện", "lookbook", "rose", "Bộ sưu tập mới", ["Quần áo", "Túi xách", "Giày dép"]],
    ["electronics", "Điện tử", "compare", "blue", "Thiết bị nổi bật", ["Điện thoại", "Đồng hồ"]],
    ["furniture", "Nội thất", "rooms", "cream", "Một góc để trở về", ["Sofa", "Bàn ghế"]],
    ["general", "Cửa hàng tổng hợp", "departments", "green", "Đủ món cho một ngày", ["Giày dép", "Quần áo", "Điện tử", "Tạp hóa", "Nội thất"]],
] as const;

export default {
    async up(query: QueryInterface): Promise<void> {
        const existing = new Set(await query.showAllTables());
        if (Object.keys(tables).some((table) => existing.has(table))) {
            throw new Error("Studio migration found pre-existing tables. Inspect the incomplete migration before retrying.");
        }
        // Table names and definitions are fixed in this migration, never taken from requests.
        for (const [table, columns] of Object.entries(tables)) {
            await query.sequelize.query(`CREATE TABLE ${table} (${columns})
                ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
        }
        await query.sequelize.transaction(async (transaction) => {
            for (const [code, label, template, palette, headline, categories] of initial) {
                await query.sequelize.query(`INSERT INTO industry_profiles (code, version, manifest, selectable, created_at)
                    VALUES (?, 1, ?, TRUE, UTC_TIMESTAMP(3))`,
                { replacements: [code, JSON.stringify({ label, categories })], transaction });
                const config = { schemaVersion: 1, palette, headline, layout: code === "general" ? "categories" : "hero" };
                await query.sequelize.query(`INSERT INTO template_versions
                    (industry_profile_id, code, version, config_schema_version, default_config, selectable, renderable, created_at)
                    SELECT id, ?, 1, 1, ?, TRUE, TRUE, UTC_TIMESTAMP(3) FROM industry_profiles WHERE code = ? AND version = 1`,
                { replacements: [code + "/" + template, JSON.stringify(config), code], transaction });
            }
        });
    },
};
