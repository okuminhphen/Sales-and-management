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
    const store = async (tx: Transaction, owner: string): Promise<string> => {
        const [profile] = await rows<{ id: string }>("SELECT id FROM industry_profiles WHERE code = 'furniture'", [], tx);
        return insert(tx, "stores", { owner_account_id: owner, industry_profile_id: profile.id, slug: `s-${randomUUID()}`,
            name: "Nếp", creation_key: randomUUID(), creation_hash: "a".repeat(64), ...stamps });
    };
    /** The same business values in every shop. Only ids and store_id differ. */
    const shopData = async (tx: Transaction, storeId: string, buyer: string, code: string) => {
        const own = { store_id: storeId };
        const branch = await insert(tx, "branches", { ...own, code, name: "Quận 3", address: "1 Test", ...stamps });
        const employee = await insert(tx, "employees", {
            ...own, account_id: buyer, branch_id: branch, code, full_name: "An", ...stamps });
        const category = await insert(tx, "categories", {
            ...own, code, name: "Sofa", slug: code.toLowerCase(), ...stamps });
        const product = await insert(tx, "products", { ...own, category_id: category, name: "Sofa",
            slug: code.toLowerCase(), base_price: "100", ...stamps });
        const [size] = await rows<{ id: string }>(`INSERT INTO sizes (name, created_at, updated_at)
            VALUES (?, ?, ?) ON CONFLICT (lower(name)) DO UPDATE SET updated_at = EXCLUDED.updated_at RETURNING id`,
        [`size-${code}`, now, now], tx);
        const variant = await insert(tx, "product_variants", {
            ...own, product_id: product, size_id: size.id, sku: code, ...stamps });
        const customer = await insert(tx, "customers", { ...own, account_id: buyer, ...stamps });
        const cart = await insert(tx, "carts", { ...own, customer_id: customer, ...stamps });
        const order = await insert(tx, "orders", { ...own, code, checkout_key: code, customer_id: customer,
            fulfillment_branch_id: branch, channel: "online", fulfillment_type: "store_pickup",
            subtotal_amount: "100", discount_amount: "0", shipping_fee: "0", total_amount: "100", placed_at: now, ...stamps });
        const voucher = await insert(tx, "vouchers", { ...own, code, discount_type: "fixed",
            discount_value: "10", starts_at: now, ends_at: new Date(now.getTime() + 86_400_000), ...stamps });
        return { branch, employee, category, product, variant, customer, cart, order, voucher, size: size.id };
    };
    const uniqueCode = () => `SP-${randomUUID().slice(0, 8).toUpperCase()}`;
    const twoShops = async (tx: Transaction) => {
        const buyer = await account(tx);
        const code = uniqueCode();
        const a = await store(tx, await account(tx)), b = await store(tx, await account(tx));
        return { buyer, code, a, b, inA: await shopData(tx, a, buyer, code), inB: await shopData(tx, b, buyer, code) };
    };

    it("gives every business table a mandatory shop, except platform-wide grants", async () => {
        const columns = await rows<{ table: string; nullable: string | null }>(`SELECT t.table_name AS "table", c.is_nullable AS nullable
            FROM information_schema.tables t LEFT JOIN information_schema.columns c
              ON c.table_schema = t.table_schema AND c.table_name = t.table_name AND c.column_name = 'store_id'
            WHERE t.table_schema = current_schema() AND t.table_type = 'BASE TABLE'`);
        const owned = columns.filter((row) => !platformTables.includes(row.table));
        expect(owned.length).toBeGreaterThan(40);
        expect(owned.filter((row) => row.nullable !== "NO")).toEqual([{ table: "account_roles", nullable: "YES" }]);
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
            ["categories", { ...own, code, name: "x", slug: "other-" + code.toLowerCase(), ...stamps }],
            ["categories", { ...own, code: uniqueCode(), name: "x", slug: code.toLowerCase(), ...stamps }],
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
            ...own, product_id: otherProduct, size_id: inA.size, sku: code.toLowerCase(), ...stamps }));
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

    it("keeps unscoped legacy writes inside happyshop and away from other shops", () => inRollback(async (tx) => {
        const { inA } = await twoShops(tx);
        const [legacy] = await rows<{ id: string; owner: string | null }>(
            "SELECT id, owner_account_id AS owner FROM stores WHERE slug = 'happyshop'", [], tx);
        expect(legacy).toEqual({ id: expect.any(String), owner: null });
        const branch = await insert(tx, "branches", { code: uniqueCode(), name: "x", address: "x", ...stamps });
        expect(await rows("SELECT store_id::text AS id FROM branches WHERE id = ?", [branch], tx)).toEqual([{ id: legacy.id }]);
        // A writer that forgets the shop cannot attach anything to another shop's records.
        await expectRejectsInSavepoint(tx, () => insert(tx, "cart_items", {
            cart_id: inA.cart, product_variant_id: inA.variant, quantity: 1, ...stamps }), /foreign key/i);
    }));

    it("only lets the unclaimed happyshop exist without an owner", () => inRollback(async (tx) => {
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
