import { randomUUID } from "node:crypto";
import { QueryTypes, type Sequelize, type Transaction } from "sequelize";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { env } from "../../src/config/env.js";
import { createV2Sequelize } from "../../src/database/v2/connection.js";
import { runV2Migrations } from "../../src/database/v2/migrate.js";
import { expectRejectsInSavepoint } from "./support/savepoint.js";

// Login, dictionaries and versioned templates are shared by the whole platform. Everything else belongs to one shop.
const platformTables = [
    "accounts", "roles", "permissions", "role_permissions", "payment_methods", "sizes",
    "industry_profiles", "template_versions", "stores", "database_v2_migrations",
];

describe.skipIf(process.env.RUN_DATABASE_V2_TESTS !== "true")("Multi-store schema on PostgreSQL", () => {
    let db: Sequelize;

    beforeAll(async () => {
        const target = env.V2_MIGRATIONS_TARGET_DATABASE;
        if (!target?.endsWith("_test")) throw new Error("Requires an isolated test database.");
        await runV2Migrations("up");
        db = createV2Sequelize(target);
    }, 30_000);
    afterAll(async () => db?.close());

    const rows = <T extends object>(sql: string, replacements: unknown[] = [], transaction?: Transaction) =>
        db.query<T>(sql, { type: QueryTypes.SELECT, replacements, transaction });

    /** Rolls every fixture back, so the shared test database keeps no second shop. */
    const inRollback = async (work: (tx: Transaction) => Promise<void>): Promise<void> => {
        const tx = await db.transaction();
        try {
            await work(tx);
        } finally {
            await tx.rollback();
        }
    };
    /** Inserts one row and returns its id. Column names are fixed by the tests below. */
    const insert = async (tx: Transaction, table: string, values: Record<string, unknown>): Promise<string> => {
        const columns = Object.keys(values);
        const [row] = await rows<{ id: string }>(
            `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")}) RETURNING id`,
            Object.values(values), tx);
        return row.id;
    };
    const now = new Date();
    const stamps = { created_at: now, updated_at: now };

    const account = (tx: Transaction) => insert(tx, "accounts", { email: `${randomUUID()}@example.test`, ...stamps });
    const furniture = async (tx: Transaction): Promise<string> =>
        (await rows<{ id: string }>("SELECT id FROM industry_profiles WHERE code = 'furniture'", [], tx))[0].id;
    const store = async (tx: Transaction, owner: string): Promise<string> => {
        return insert(tx, "stores", { owner_account_id: owner, industry_profile_id: await furniture(tx), slug: `s-${randomUUID()}`,
            name: "Nếp", creation_key: randomUUID(), creation_hash: "a".repeat(64), ...stamps });
    };
    /** The same business values in every shop. Only ids and store_id differ. */
    const shopData = async (tx: Transaction, storeId: string, buyer: string, code: string) => {
        const own = { store_id: storeId };
        const branch = await insert(tx, "branches", { ...own, code, name: "Quận 3", address: "1 Test", ...stamps });
        const employee = await insert(tx, "employees", {
            ...own, account_id: buyer, branch_id: branch, code, full_name: "An", ...stamps });
        const profile = await furniture(tx);
        const category = await insert(tx, "categories", {
            ...own, catalog_profile_id: profile, code, name: "Sofa", slug: code.toLowerCase(), ...stamps });
        const product = await insert(tx, "products", { ...own, category_id: category, name: "Sofa",
            slug: code.toLowerCase(), base_price: "100", ...stamps });
        const variant = await insert(tx, "product_variants", {
            ...own, product_id: product, option_key: "default", sku: code, ...stamps });
        const customer = await insert(tx, "customers", { ...own, account_id: buyer, ...stamps });
        const cart = await insert(tx, "carts", { ...own, customer_id: customer, ...stamps });
        const order = await insert(tx, "orders", { ...own, code, checkout_key: code, customer_id: customer,
            fulfillment_branch_id: branch, channel: "online", fulfillment_type: "store_pickup",
            subtotal_amount: "100", discount_amount: "0", shipping_fee: "0", total_amount: "100", placed_at: now, ...stamps });
        const voucher = await insert(tx, "vouchers", { ...own, code, discount_type: "fixed",
            discount_value: "10", starts_at: now, ends_at: new Date(now.getTime() + 86_400_000), ...stamps });
        return { profile, branch, employee, category, product, variant, customer, cart, order, voucher };
    };
    const uniqueCode = () => `SP-${randomUUID().slice(0, 8).toUpperCase()}`;
    const twoShops = async (tx: Transaction) => {
        const buyer = await account(tx);
        const code = uniqueCode();
        const a = await store(tx, await account(tx)), b = await store(tx, await account(tx));
        return { buyer, code, a, b, inA: await shopData(tx, a, buyer, code), inB: await shopData(tx, b, buyer, code) };
    };

    it("gives every business table a mandatory shop, except platform-wide grants", async () => {
        const columns = await rows<{ table: string; nullable: string | null; fallback: string | null }>(`SELECT
              t.table_name AS "table", c.is_nullable AS nullable, c.column_default AS fallback
            FROM information_schema.tables t LEFT JOIN information_schema.columns c
              ON c.table_schema = t.table_schema AND c.table_name = t.table_name AND c.column_name = 'store_id'
            WHERE t.table_schema = current_schema() AND t.table_type = 'BASE TABLE'`);
        const owned = columns.filter((row) => !platformTables.includes(row.table));
        expect(owned.length).toBeGreaterThan(40);
        expect(owned.filter((row) => row.nullable !== "NO").map((row) => row.table)).toEqual(["account_roles"]);
        expect(owned.filter((row) => row.fallback !== null)).toEqual([]);
        expect(columns.filter((row) => platformTables.includes(row.table) && row.nullable !== null)).toEqual([]);
    });

    it("pins both ends of every foreign key between shop tables to the same shop", async () => {
        const unscoped = await rows<{ name: string }>(`SELECT c.conrelid::regclass || '.' || c.conname AS name
            FROM pg_constraint c
            JOIN pg_attribute child ON child.attrelid = c.conrelid AND child.attname = 'store_id' AND NOT child.attisdropped
            JOIN pg_attribute parent ON parent.attrelid = c.confrelid AND parent.attname = 'store_id' AND NOT parent.attisdropped
            WHERE c.contype = 'f' AND c.connamespace = current_schema()::regnamespace
              AND NOT EXISTS (SELECT 1 FROM generate_subscripts(c.conkey, 1) i
                  WHERE c.conkey[i] = child.attnum AND c.confkey[i] = parent.attnum)`);
        expect(unscoped).toEqual([]);
        const missing = await rows<{ table: string }>(`SELECT a.attrelid::regclass::text AS "table" FROM pg_attribute a
            JOIN pg_class t ON t.oid = a.attrelid AND t.relkind = 'r' AND t.relnamespace = current_schema()::regnamespace
            WHERE a.attname = 'store_id' AND NOT EXISTS (SELECT 1 FROM pg_constraint c
                WHERE c.contype = 'f' AND c.conrelid = a.attrelid AND a.attnum = c.conkey[1]
                  AND c.confrelid = 'stores'::regclass)`);
        expect(missing).toEqual([]);
    });

    it("starts the primary key of every shop table with its shop", async () => {
        const keys = await rows<{ table: string; key: string[] }>(`SELECT c.conrelid::regclass::text AS "table",
              (SELECT json_agg(a.attname ORDER BY k.position) FROM unnest(c.conkey) WITH ORDINALITY k(attnum, position)
                  JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum) AS key
            FROM pg_constraint c
            WHERE c.contype = 'p' AND c.connamespace = current_schema()::regnamespace`);
        const owned = keys.filter((row) => !platformTables.includes(row.table));
        expect(owned.length).toBeGreaterThan(40);
        // A platform-wide grant belongs to no shop, and a primary key cannot hold an empty column.
        expect(owned.filter((row) => row.key[0] !== "store_id")).toEqual([{ table: "account_roles", key: ["id"] }]);
    });

    it("keeps no key on the id alone, and still gives every row of a table its own id", async () => {
        const alone = await rows<{ table: string }>(`SELECT i.indrelid::regclass::text AS "table" FROM pg_index i
            JOIN pg_attribute id ON id.attrelid = i.indrelid AND id.attname = 'id' AND id.attnum = i.indkey[0]
            JOIN pg_attribute shop ON shop.attrelid = i.indrelid AND shop.attname = 'store_id' AND NOT shop.attisdropped
            JOIN pg_class t ON t.oid = i.indrelid AND t.relnamespace = current_schema()::regnamespace
            WHERE i.indnkeyatts = 1`);
        expect(alone).toEqual([{ table: "account_roles" }]);
        // One counter per table hands out the ids, so two shops never share one.
        const uncounted = await rows<{ table: string }>(`SELECT a.attrelid::regclass::text AS "table" FROM pg_attribute a
            JOIN pg_class t ON t.oid = a.attrelid AND t.relkind = 'r' AND t.relnamespace = current_schema()::regnamespace
            WHERE a.attname = 'id' AND a.attidentity = ''`);
        expect(uncounted).toEqual([]);
    });

    it("finds the next event to publish without reading the ones nobody waits for", async () => {
        const [index] = await rows<{ definition: string }>(
            "SELECT pg_get_indexdef('idx_outbox_events_dispatch'::regclass) AS definition");
        expect(index?.definition).toMatch(/\(event_type, id\) WHERE \(published_at IS NULL\)$/);
    });

    it("keeps no other index that only repeats the primary key", async () => {
        const redundant = await rows<{ name: string }>(`SELECT other.indexrelid::regclass::text AS name
            FROM pg_index other
            JOIN pg_index key ON key.indrelid = other.indrelid AND key.indisprimary AND other.indnkeyatts <= key.indnkeyatts
            JOIN pg_class t ON t.oid = other.indrelid AND t.relnamespace = current_schema()::regnamespace
            WHERE NOT other.indisprimary AND other.indpred IS NULL AND other.indexprs IS NULL
              AND (string_to_array(key.indkey::text, ' '))[1:other.indnkeyatts] = string_to_array(other.indkey::text, ' ')
              AND (NOT other.indisunique OR other.indnkeyatts = key.indnkeyatts)`);
        expect(redundant).toEqual([]);
    });

    it("lets two shops reuse every business code and share one account", () => inRollback(async (tx) => {
        const { a, b, inA, inB } = await twoShops(tx);
        expect(a).not.toBe(b);
        for (const key of ["branch", "employee", "category", "product", "variant", "customer", "order", "voucher"] as const) {
            expect(inA[key], key).not.toBe(inB[key]);
        }
    }));

    it("still rejects duplicates inside one shop", () => inRollback(async (tx) => {
        const { a, buyer, code, inA } = await twoShops(tx);
        const own = { store_id: a };
        const later = new Date(now.getTime() + 1000);
        const attempts: Array<[string, Record<string, unknown>]> = [
            ["branches", { ...own, code, name: "x", address: "x", ...stamps }],
            ["employees", { ...own, branch_id: inA.branch, code, full_name: "x", ...stamps }],
            ["employees", { ...own, account_id: buyer, branch_id: inA.branch, code: uniqueCode(), full_name: "x", ...stamps }],
            ["categories", { ...own, catalog_profile_id: inA.profile, code, name: "x", slug: "other-" + code.toLowerCase(), ...stamps }],
            ["categories", { ...own, catalog_profile_id: inA.profile, code: uniqueCode(), name: "x", slug: code.toLowerCase(), ...stamps }],
            ["products", { ...own, category_id: inA.category, name: "x", slug: code.toLowerCase(), base_price: "1", ...stamps }],
            ["customers", { ...own, account_id: buyer, ...stamps }],
            ["vouchers", { ...own, code, discount_type: "fixed", discount_value: "1", starts_at: now, ends_at: later, ...stamps }],
            ["orders", { ...own, code: uniqueCode(), checkout_key: code, customer_id: inA.customer, fulfillment_branch_id: inA.branch,
                channel: "online", fulfillment_type: "store_pickup", subtotal_amount: "1", discount_amount: "0",
                shipping_fee: "0", total_amount: "1", placed_at: now, ...stamps }],
        ];
        for (const [table, values] of attempts) {
            await expectRejectsInSavepoint(tx, () => insert(tx, table, values));
        }
        const otherProduct = await insert(tx, "products", { ...own, category_id: inA.category, name: "x",
            slug: uniqueCode().toLowerCase(), base_price: "1", ...stamps });
        await expectRejectsInSavepoint(tx, () => insert(tx, "product_variants", {
            ...own, product_id: otherProduct, option_key: "default", sku: code.toLowerCase(), ...stamps }));
    }));

    /** One product with two sizes, and its first SKU on size M. */
    const sized = async (tx: Transaction, own: { store_id: string }, product: string, variant: string) => {
        const option = await insert(tx, "product_options", { ...own, product_id: product, code: "size", label: "Cỡ", sort_order: 0 });
        const value = (code: string) => insert(tx, "product_option_values",
            { ...own, product_id: product, option_id: option, code, label: code.toUpperCase(), sort_order: 0 });
        const m = await value("m"), l = await value("l");
        const pick = (values: Record<string, string>) => db.query(
            "INSERT INTO variant_values (store_id, product_id, variant_id, option_id, value_id) VALUES (?, ?, ?, ?, ?)",
            { transaction: tx, replacements: [values.store ?? own.store_id, values.product ?? product, values.variant ?? variant,
                values.option ?? option, values.value ?? m] });
        await pick({});
        return { option, m, l, pick };
    };

    it("gives a SKU one value of each choice, and only of its own product and shop", () => inRollback(async (tx) => {
        const { a, b, inA, inB } = await twoShops(tx);
        const own = { store_id: a };
        const { option, l, pick } = await sized(tx, own, inA.product, inA.variant);
        const otherProduct = await insert(tx, "products", { ...own, category_id: inA.category, name: "Bàn", slug: "ban", base_price: "1", ...stamps });
        const otherVariant = await insert(tx, "product_variants", { ...own, product_id: otherProduct, option_key: "default", sku: uniqueCode(), ...stamps });
        const elsewhere = await sized(tx, { store_id: b }, inB.product, inB.variant);
        await expectRejectsInSavepoint(tx, () => pick({ value: l }), /variant_values_pkey|Validation error/);
        const foreignKey = /foreign key/i;
        await expectRejectsInSavepoint(tx, () => pick({ variant: otherVariant }), foreignKey);
        await expectRejectsInSavepoint(tx, () => pick({ product: otherProduct, variant: otherVariant }), foreignKey);
        await expectRejectsInSavepoint(tx, () => pick({ option: elsewhere.option, value: elsewhere.m }), foreignKey);
        await expectRejectsInSavepoint(tx, () => pick({ store: b }), foreignKey);
        // The same name twice, for the choice or for one of its values.
        await expectRejectsInSavepoint(tx, () => insert(tx, "product_options",
            { ...own, product_id: inA.product, code: "size", label: "x", sort_order: 1 }));
        await expectRejectsInSavepoint(tx, () => insert(tx, "product_option_values",
            { ...own, product_id: inA.product, option_id: option, code: "m", label: "x", sort_order: 1 }));
    }));

    it("keeps one SKU for each combination, and no SKU that costs nothing", () => inRollback(async (tx) => {
        const { a, inA } = await twoShops(tx);
        const sku = (values: Record<string, unknown>) => insert(tx, "product_variants",
            { store_id: a, product_id: inA.product, option_key: "1=1", sku: uniqueCode(), ...stamps, ...values });
        await expectRejectsInSavepoint(tx, () => sku({ option_key: "default" }));
        for (const price of ["0", "-1"]) await expectRejectsInSavepoint(tx, () => sku({ price_override: price }), /chk_product_variants_price/);
        await sku({ price_override: "120.5" });
    }));

    it("refuses a category that names no product form, or one that does not exist", () => inRollback(async (tx) => {
        const shop = await store(tx, await account(tx));
        const category = { store_id: shop, code: uniqueCode(), name: "x", slug: "x", ...stamps };
        await expectRejectsInSavepoint(tx, () => insert(tx, "categories", category), /catalog_profile_id/);
        await expectRejectsInSavepoint(tx, () => insert(tx, "categories", { ...category, catalog_profile_id: "9007199254740993" }),
            /fk_categories_profile/);
    }));

    it("rejects any row that mixes two shops, whichever side store_id names", () => inRollback(async (tx) => {
        const { a, b, inA, inB } = await twoShops(tx);
        const foreignKey = /foreign key/i;
        const line = { cart_id: inB.cart, product_variant_id: inA.variant, quantity: 1, ...stamps };
        await expectRejectsInSavepoint(tx, () => insert(tx, "cart_items", { store_id: b, ...line }), foreignKey);
        await expectRejectsInSavepoint(tx, () => insert(tx, "cart_items", { store_id: a, ...line }), foreignKey);
        await expectRejectsInSavepoint(tx, () => insert(tx, "inventories", {
            store_id: a, branch_id: inA.branch, product_variant_id: inB.variant, stock: 1, ...stamps }), foreignKey);
        await expectRejectsInSavepoint(tx, () => insert(tx, "products", {
            store_id: a, category_id: inB.category, name: "x", slug: "x-y", base_price: "1", ...stamps }), foreignKey);
        await expectRejectsInSavepoint(tx, () => db.query("UPDATE orders SET fulfillment_branch_id = ? WHERE id = ?",
            { replacements: [inB.branch, inA.order], transaction: tx }), foreignKey);
        // Moving a parent would drag or orphan its children.
        await expectRejectsInSavepoint(tx, () => db.query("UPDATE products SET store_id = ?, slug = 'moved' WHERE id = ?",
            { replacements: [b, inA.product], transaction: tx }), foreignKey);
    }));

    it("rejects a write that names no shop instead of guessing one", () => inRollback(async (tx) => {
        const { inA } = await twoShops(tx);
        const noShop = /null value in column "store_id"/;
        await expectRejectsInSavepoint(tx, () => insert(tx, "branches", {
            code: uniqueCode(), name: "x", address: "x", ...stamps }), noShop);
        await expectRejectsInSavepoint(tx, () => insert(tx, "cart_items", {
            cart_id: inA.cart, product_variant_id: inA.variant, quantity: 1, ...stamps }), noShop);
    }));

    it("only lets the unclaimed happyshop exist without an owner", () => inRollback(async (tx) => {
        expect(await rows("SELECT owner_account_id AS owner FROM stores WHERE slug = 'happyshop'", [], tx)).toEqual([{ owner: null }]);
        const [profile] = await rows<{ id: string }>("SELECT id FROM industry_profiles WHERE code = 'general'", [], tx);
        await expectRejectsInSavepoint(tx, () => insert(tx, "stores", { industry_profile_id: profile.id, slug: "no-owner",
            name: "x", creation_key: randomUUID(), creation_hash: "a".repeat(64), ...stamps }), /ck_stores_owner/);
    }));

    it("ties each grant to the shop its scope names", () => inRollback(async (tx) => {
        const { a, buyer, inA, inB } = await twoShops(tx);
        const [role] = await rows<{ id: number }>(`INSERT INTO roles (code, name, created_at, updated_at)
            VALUES (?, 'x', ?, ?) RETURNING id`, [`R-${uniqueCode()}`, now, now], tx);
        const grant = (values: Record<string, unknown>) =>
            insert(tx, "account_roles", { account_id: buyer, role_id: role.id, assigned_at: now, ...values });
        await grant({ scope_type: "global", scope_key: "GLOBAL" });
        await grant({ scope_type: "store", scope_key: `STORE:${a}`, store_id: a });
        await grant({ scope_type: "branch", scope_key: `BRANCH:${inA.branch}`, store_id: a, branch_id: inA.branch });
        const scope = /chk_account_role_scope/;
        await expectRejectsInSavepoint(tx, () => grant({ scope_type: "global", scope_key: "GLOBAL", store_id: a }), scope);
        await expectRejectsInSavepoint(tx, () => grant({ scope_type: "store", scope_key: "STORE:0", store_id: a }), scope);
        await expectRejectsInSavepoint(tx, () => grant({
            scope_type: "branch", scope_key: `BRANCH:${inB.branch}`, branch_id: inB.branch }), scope);
        await expectRejectsInSavepoint(tx, () => grant({
            scope_type: "branch", scope_key: `BRANCH:${inB.branch}`, store_id: a, branch_id: inB.branch }), /foreign key/i);
    }));
});
