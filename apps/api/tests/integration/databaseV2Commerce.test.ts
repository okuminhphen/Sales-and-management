import { expectRejectsInSavepoint } from "./support/savepoint.js";
import { insertedId } from "../../src/database/v2/inserted-id.js";
import { randomUUID } from "node:crypto";
import { QueryTypes, Sequelize, type Transaction } from "sequelize";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { env } from "../../src/config/env.js";
import { runV2Migrations } from "../../src/database/v2/migrate.js";
import { HAPPYSHOP, HAPPYSHOP_PROFILE } from "./support/happyshop.js";

const runDatabaseV2Tests = process.env.RUN_DATABASE_V2_TESTS === "true";

describe.skipIf(!runDatabaseV2Tests)("Database V2 commerce on PostgreSQL", () => {
    let sequelize: Sequelize;

    beforeAll(async () => {
        if (!env.V2_MIGRATIONS_TARGET_DATABASE?.endsWith("_test")) {
            throw new Error("Database V2 tests require an explicit _test database.");
        }
        await runV2Migrations("up");
        sequelize = new Sequelize(
            env.V2_MIGRATIONS_TARGET_DATABASE,
            env.DATABASE_USER,
            env.DATABASE_PASSWORD,
            {
                host: env.DATABASE_HOST,
                port: env.DATABASE_PORT,
                dialect: "postgres",
                logging: false,
            },
        );
        await sequelize.authenticate();
    });

    afterAll(async () => {
        await sequelize?.close();
    });

    const insert = async (
        sql: string,
        values: Array<string | number>,
        transaction: Transaction,
    ): Promise<string> => {
        const id = insertedId(await sequelize.query(sql + " RETURNING id", {
            replacements: values,
            transaction,
            type: QueryTypes.INSERT,
        }));
        return String(id);
    };

    const seedReferences = async (transaction: Transaction) => {
        const token = randomUUID().slice(0, 8);
        const accountId = await insert(
            "INSERT INTO \"accounts\" (\"email\", \"status\", \"created_at\", \"updated_at\") VALUES (?, 'active', statement_timestamp(), statement_timestamp())",
            [`v2-test-${token}@example.invalid`],
            transaction,
        );
        const customerId = await insert(
            `INSERT INTO "customers" (store_id, "account_id", "created_at", "updated_at") VALUES (${HAPPYSHOP}, ?, statement_timestamp(), statement_timestamp())`,
            [accountId],
            transaction,
        );
        const branchId = await insert(
            `INSERT INTO "branches" (store_id, "code", "name", "address", "created_at", "updated_at") VALUES (${HAPPYSHOP}, ?, 'V2 test', 'Test address', statement_timestamp(), statement_timestamp())`,
            [`V2-${token.toUpperCase()}`],
            transaction,
        );
        const categoryId = await insert(
            `INSERT INTO "categories" (store_id, catalog_profile_id, "code", "name", "slug", "created_at", "updated_at") VALUES (${HAPPYSHOP}, ${HAPPYSHOP_PROFILE}, ?, 'V2 test', ?, statement_timestamp(), statement_timestamp())`,
            [`CAT-${token.toUpperCase()}`, `category-${token}`],
            transaction,
        );
        const productId = await insert(
            `INSERT INTO "products" (store_id, "category_id", "name", "slug", "base_price", "created_at", "updated_at") VALUES (${HAPPYSHOP}, ?, 'V2 test', ?, '100.0000', statement_timestamp(), statement_timestamp())`,
            [categoryId, `product-${token}`],
            transaction,
        );
        const sizeId = await insert(
            "INSERT INTO \"sizes\" (\"name\", \"created_at\", \"updated_at\") VALUES (?, statement_timestamp(), statement_timestamp())",
            [`SIZE-${token.toUpperCase()}`],
            transaction,
        );
        const variantId = await insert(
            `INSERT INTO "product_variants" (store_id, "product_id", "option_key", "sku", "created_at", "updated_at") VALUES (${HAPPYSHOP}, ?, ?, ?, statement_timestamp(), statement_timestamp())`,
            [productId, sizeId, `SKU-${token.toUpperCase()}`],
            transaction,
        );
        return { token, accountId, customerId, branchId, productId, variantId };
    };

    const insertOrder = async (
        transaction: Transaction,
        references: Awaited<ReturnType<typeof seedReferences>>,
        amount: string,
        checkoutKey = `checkout-${randomUUID()}`,
    ): Promise<string> =>
        insert(
            `INSERT INTO "orders" (store_id,
                "code", "checkout_key", "customer_id", "fulfillment_branch_id",
                "channel", "fulfillment_type", "subtotal_amount", "discount_amount",
                "shipping_fee", "total_amount", "placed_at", "created_at", "updated_at"
            ) VALUES (${HAPPYSHOP}, ?, ?, ?, ?, 'online', 'delivery', '100.0000', '10.0000', '5.0000', ?, statement_timestamp(), statement_timestamp(), statement_timestamp())`,
            [`ORDER-${randomUUID().slice(0, 8)}`, checkoutKey, references.customerId, references.branchId, amount],
            transaction,
        );

    it("creates the 11 commerce tables and the deferred review/order item FK", async () => {
        const tables = await sequelize.query<{ tableName: string }>(
            `SELECT table_name AS "tableName" FROM information_schema.tables
             WHERE table_schema = current_schema() AND table_name IN
             ('carts', 'cart_items', 'orders', 'order_items', 'order_status_history',
              'vouchers', 'voucher_branches', 'voucher_redemptions',
              'payment_methods', 'payments', 'payment_events')`,
            { type: QueryTypes.SELECT },
        );
        expect(tables).toHaveLength(11);
        const reviewForeignKeys = await sequelize
            .getQueryInterface()
            .getForeignKeyReferencesForTable("reviews");
        expect(reviewForeignKeys).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    columnName: "order_item_id",
                    referencedTableName: "order_items",
                }),
            ]),
        );
    });

    it("accepts exact DECIMAL totals and a complete order item snapshot", async () => {
        const transaction = await sequelize.transaction();
        try {
            const references = await seedReferences(transaction);
            const orderId = await insertOrder(transaction, references, "95.0000");
            const itemId = await insert(
                `INSERT INTO "order_items" (store_id,
                    "order_id", "product_id", "product_variant_id", "sku_snapshot",
                    "product_name_snapshot", "options_snapshot", "unit_price",
                    "discount_amount", "quantity", "line_total", "created_at"
                ) VALUES (${HAPPYSHOP}, ?, ?, ?, 'SKU-SNAPSHOT', 'Product snapshot', '[{"code":"size","label":"Cỡ","value":"M"}]', '100.0000', '10.0000', 1, '90.0000', statement_timestamp())`,
                [orderId, references.productId, references.variantId],
                transaction,
            );
            const rows = await sequelize.query<{ total_amount: string; line_total: string }>(
                `SELECT o.total_amount, i.line_total FROM "orders" o
                 JOIN "order_items" i ON i.order_id = o.id WHERE i.id = ?`,
                { replacements: [itemId], transaction, type: QueryTypes.SELECT },
            );
            expect(rows).toEqual([{ total_amount: "95.0000", line_total: "90.0000" }]);
        } finally {
            await transaction.rollback();
        }
    });

    it("rejects invalid money identity and duplicate checkout keys", async () => {
        const transaction = await sequelize.transaction();
        try {
            const references = await seedReferences(transaction);
            const checkoutKey = `checkout-${randomUUID()}`;
            await insertOrder(transaction, references, "95.0000", checkoutKey);
            await expectRejectsInSavepoint(transaction, () => insertOrder(transaction, references, "96.0000"));
            await expectRejectsInSavepoint(transaction, () => insertOrder(transaction, references, "95.0000", checkoutKey),);
        } finally {
            await transaction.rollback();
        }
    });

    it("enforces cart quantity and one variant per cart", async () => {
        const transaction = await sequelize.transaction();
        try {
            const references = await seedReferences(transaction);
            const cartId = await insert(
                `INSERT INTO "carts" (store_id, "customer_id", "created_at", "updated_at") VALUES (${HAPPYSHOP}, ?, statement_timestamp(), statement_timestamp())`,
                [references.customerId],
                transaction,
            );
            await insert(
                `INSERT INTO "cart_items" (store_id, "cart_id", "product_variant_id", "quantity", "created_at", "updated_at") VALUES (${HAPPYSHOP}, ?, ?, 2, statement_timestamp(), statement_timestamp())`,
                [cartId, references.variantId],
                transaction,
            );
            await expectRejectsInSavepoint(transaction, () => insert(
                `INSERT INTO "cart_items" (store_id, "cart_id", "product_variant_id", "quantity", "created_at", "updated_at") VALUES (${HAPPYSHOP}, ?, ?, 0, statement_timestamp(), statement_timestamp())`,
                [cartId, references.variantId],
                transaction,
            ));
            await expectRejectsInSavepoint(transaction, () => insert(
                `INSERT INTO "cart_items" (store_id, "cart_id", "product_variant_id", "quantity", "created_at", "updated_at") VALUES (${HAPPYSHOP}, ?, ?, 1, statement_timestamp(), statement_timestamp())`,
                [cartId, references.variantId],
                transaction,
            ));
        } finally {
            await transaction.rollback();
        }
    });

    it("enforces payment amount and provider idempotency keys", async () => {
        const transaction = await sequelize.transaction();
        try {
            const references = await seedReferences(transaction);
            const orderId = await insertOrder(transaction, references, "95.0000");
            const methodId = await insert(
                "INSERT INTO \"payment_methods\" (\"code\", \"name\", \"created_at\", \"updated_at\") VALUES (?, 'V2 test', statement_timestamp(), statement_timestamp())",
                [`method-${references.token}`.toUpperCase()],
                transaction,
            );
            const insertPayment = (merchantReference: string, providerTransactionId: string, amount: string) =>
                insert(
                    `INSERT INTO "payments" (store_id, "order_id", "payment_method_id", "provider", "merchant_reference", "provider_transaction_id", "amount", "created_at", "updated_at") VALUES (${HAPPYSHOP}, ?, ?, 'fake_provider', ?, ?, ?, statement_timestamp(), statement_timestamp())`,
                    [orderId, methodId, merchantReference, providerTransactionId, amount],
                    transaction,
                );
            const paymentId = await insertPayment("merchant-a", "transaction-a", "95.0000");
            await expectRejectsInSavepoint(transaction, () => insertPayment("merchant-b", "transaction-b", "0.0000"));
            await expectRejectsInSavepoint(transaction, () => insertPayment("merchant-a", "transaction-c", "95.0000"));
            await expectRejectsInSavepoint(transaction, () => insertPayment("merchant-c", "transaction-a", "95.0000"));

            const insertEvent = (eventKey: string) => insert(
                `INSERT INTO "payment_events" (store_id, "payment_id", "provider", "event_key", "event_type", "verified_at", "created_at") VALUES (${HAPPYSHOP}, ?, 'fake_provider', ?, 'paid', statement_timestamp(), statement_timestamp())`,
                [paymentId, eventKey],
                transaction,
            );
            await insertEvent("event-a");
            await expectRejectsInSavepoint(transaction, () => insertEvent("event-a"));
        } finally {
            await transaction.rollback();
        }
    });

    it("enforces voucher limits, dates, and one redemption per order", async () => {
        const transaction = await sequelize.transaction();
        try {
            const references = await seedReferences(transaction);
            const orderId = await insertOrder(transaction, references, "95.0000");
            const insertVoucher = (code: string, value: string, endOffsetDays: number) => insert(
                `INSERT INTO "vouchers" (store_id, "code", "discount_type", "discount_value", "starts_at", "ends_at", "created_at", "updated_at") VALUES (${HAPPYSHOP}, ?, 'percent', ?, statement_timestamp(), statement_timestamp() + (? * INTERVAL '1 DAY'), statement_timestamp(), statement_timestamp())`,
                [code, value, endOffsetDays],
                transaction,
            );
            const voucherId = await insertVoucher(`VOUCHER-${references.token.toUpperCase()}`, "10.0000", 1);
            await expectRejectsInSavepoint(transaction, () => insertVoucher(`VOUCHER-BAD-${references.token.toUpperCase()}`, "101.0000", 1));
            await expectRejectsInSavepoint(transaction, () => insertVoucher(`VOUCHER-DATE-${references.token.toUpperCase()}`, "10.0000", -1));
            const redeem = () => insert(
                `INSERT INTO "voucher_redemptions" (store_id, "voucher_id", "order_id", "customer_id", "voucher_code_snapshot", "discount_amount", "reserved_at") VALUES (${HAPPYSHOP}, ?, ?, ?, 'VOUCHER-SNAPSHOT', '10.0000', statement_timestamp())`,
                [voucherId, orderId, references.customerId],
                transaction,
            );
            await redeem();
            await expectRejectsInSavepoint(transaction, () => redeem());
        } finally {
            await transaction.rollback();
        }
    });
});
