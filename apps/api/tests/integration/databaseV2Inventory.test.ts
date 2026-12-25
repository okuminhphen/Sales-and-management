import { expectRejectsInSavepoint } from "./support/savepoint.js";
import { insertedId } from "../../src/database/v2/inserted-id.js";
import { randomUUID } from "node:crypto";
import { QueryTypes, Sequelize, type Transaction } from "sequelize";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { env } from "../../src/config/env.js";
import { runV2Migrations } from "../../src/database/v2/migrate.js";
import { HAPPYSHOP, HAPPYSHOP_PROFILE } from "./support/happyshop.js";

const runDatabaseV2Tests = process.env.RUN_DATABASE_V2_TESTS === "true";

describe.skipIf(!runDatabaseV2Tests)("Database V2 inventory on PostgreSQL", () => {
    let sequelize: Sequelize;

    beforeAll(async () => {
        if (!env.V2_MIGRATIONS_TARGET_DATABASE?.endsWith("_test")) {
            throw new Error("Database V2 tests require an explicit _test database.");
        }
        await runV2Migrations("up");
        sequelize = new Sequelize(
            env.V2_MIGRATIONS_TARGET_DATABASE, env.DATABASE_USER, env.DATABASE_PASSWORD,
            { host: env.DATABASE_HOST, port: env.DATABASE_PORT, dialect: "postgres", logging: false },
        );
        await sequelize.authenticate();
    });

    afterAll(async () => {
        await sequelize?.close();
    });

    const insert = async (sql: string, values: Array<string | number | null>, transaction: Transaction) => {
        const id = insertedId(await sequelize.query(sql + " RETURNING id", {
            replacements: values, transaction, type: QueryTypes.INSERT,
        }));
        return String(id);
    };

    const seedReferences = async (transaction: Transaction) => {
        const token = randomUUID().slice(0, 8);
        const accountId = await insert(
            "INSERT INTO \"accounts\" (\"email\", \"status\", \"created_at\", \"updated_at\") VALUES (?, 'active', statement_timestamp(), statement_timestamp())",
            [`inventory-${token}@example.invalid`], transaction,
        );
        const branchId = await insert(
            `INSERT INTO "branches" (store_id, "code", "name", "address", "created_at", "updated_at") VALUES (${HAPPYSHOP}, ?, 'Source', 'Test address', statement_timestamp(), statement_timestamp())`,
            [`SRC-${token.toUpperCase()}`], transaction,
        );
        const destinationBranchId = await insert(
            `INSERT INTO "branches" (store_id, "code", "name", "address", "created_at", "updated_at") VALUES (${HAPPYSHOP}, ?, 'Destination', 'Test address', statement_timestamp(), statement_timestamp())`,
            [`DST-${token.toUpperCase()}`], transaction,
        );
        const categoryId = await insert(
            `INSERT INTO "categories" (store_id, catalog_profile_id, "code", "name", "slug", "created_at", "updated_at") VALUES (${HAPPYSHOP}, ${HAPPYSHOP_PROFILE}, ?, 'Inventory', ?, statement_timestamp(), statement_timestamp())`,
            [`CAT-${token.toUpperCase()}`, `inventory-${token}`], transaction,
        );
        const productId = await insert(
            `INSERT INTO "products" (store_id, "category_id", "name", "slug", "base_price", "created_at", "updated_at") VALUES (${HAPPYSHOP}, ?, 'Inventory', ?, '100.0000', statement_timestamp(), statement_timestamp())`,
            [categoryId, `product-${token}`], transaction,
        );
        const sizeId = await insert(
            "INSERT INTO \"sizes\" (\"name\", \"created_at\", \"updated_at\") VALUES (?, statement_timestamp(), statement_timestamp())",
            [`SIZE-${token.toUpperCase()}`], transaction,
        );
        const variantId = await insert(
            `INSERT INTO "product_variants" (store_id, "product_id", "option_key", "sku", "created_at", "updated_at") VALUES (${HAPPYSHOP}, ?, ?, ?, statement_timestamp(), statement_timestamp())`,
            [productId, sizeId, `SKU-${token.toUpperCase()}`], transaction,
        );
        const orderId = await insert(
            `INSERT INTO "orders" (store_id, "code", "checkout_key", "fulfillment_branch_id", "created_by_account_id", "channel", "fulfillment_type", "subtotal_amount", "total_amount", "placed_at", "created_at", "updated_at") VALUES (${HAPPYSHOP}, ?, ?, ?, ?, 'in_store', 'carry_out', '100.0000', '100.0000', statement_timestamp(), statement_timestamp(), statement_timestamp())`,
            [`ORDER-${token.toUpperCase()}`, `checkout-${randomUUID()}`, branchId, accountId], transaction,
        );
        const orderItemId = await insert(
            `INSERT INTO "order_items" (store_id, "order_id", "sku_snapshot", "product_name_snapshot", "options_snapshot", "unit_price", "quantity", "line_total", "created_at") VALUES (${HAPPYSHOP}, ?, 'SKU', 'Product', '[{"code":"size","label":"Cỡ","value":"M"}]', '100.0000', 1, '100.0000', statement_timestamp())`,
            [orderId], transaction,
        );
        const requestId = await insert(
            `INSERT INTO "stock_requests" (store_id, "code", "from_branch_id", "to_branch_id", "created_by_account_id", "created_at", "updated_at") VALUES (${HAPPYSHOP}, ?, ?, ?, ?, statement_timestamp(), statement_timestamp())`,
            [`REQUEST-${token.toUpperCase()}`, destinationBranchId, branchId, accountId], transaction,
        );
        const transferId = await insert(
            `INSERT INTO "transfer_receipts" (store_id, "stock_request_id", "code", "from_branch_id", "to_branch_id", "created_by_account_id", "created_at", "updated_at") VALUES (${HAPPYSHOP}, ?, ?, ?, ?, ?, statement_timestamp(), statement_timestamp())`,
            [requestId, `TRANSFER-${token.toUpperCase()}`, branchId, destinationBranchId, accountId], transaction,
        );
        const transferItemId = await insert(
            `INSERT INTO "transfer_receipt_items" (store_id, "transfer_receipt_id", "product_variant_id", "quantity", "created_at", "updated_at") VALUES (${HAPPYSHOP}, ?, ?, 3, statement_timestamp(), statement_timestamp())`,
            [transferId, variantId], transaction,
        );
        const inventoryId = await insert(
            `INSERT INTO "inventories" (store_id, "branch_id", "product_variant_id", "stock", "created_at", "updated_at") VALUES (${HAPPYSHOP}, ?, ?, 3, statement_timestamp(), statement_timestamp())`,
            [branchId, variantId], transaction,
        );
        return { token, accountId, branchId, destinationBranchId, variantId, orderItemId, transferItemId, inventoryId };
    };

    it("creates nine tables and 37 typed foreign keys", async () => {
        const tables = await sequelize.query<{ tableName: string }>(
            "SELECT table_name AS \"tableName\" FROM information_schema.tables WHERE table_schema = current_schema() AND table_name IN ('inventories', 'inventory_reservations', 'inventory_movements', 'stock_requests', 'stock_request_items', 'stock_request_history', 'transfer_receipts', 'transfer_receipt_items', 'transfer_history')",
            { type: QueryTypes.SELECT },
        );
        expect(tables).toHaveLength(9);
        const foreignKeys = await sequelize.query<{ constraintName: string }>(
            "SELECT DISTINCT kcu.table_name, kcu.constraint_name AS \"constraintName\" FROM information_schema.key_column_usage kcu JOIN information_schema.table_constraints tc ON tc.constraint_schema = kcu.constraint_schema AND tc.constraint_name = kcu.constraint_name AND tc.constraint_type = 'FOREIGN KEY' WHERE kcu.table_schema = current_schema() AND kcu.table_name IN ('inventories', 'inventory_reservations', 'inventory_movements', 'stock_requests', 'stock_request_items', 'stock_request_history', 'transfer_receipts', 'transfer_receipt_items', 'transfer_history')",
            { type: QueryTypes.SELECT },
        );
        expect(foreignKeys).toHaveLength(37);
    });

    it("enforces stock, reservation owner XOR, positive quantity and idempotency", async () => {
        const transaction = await sequelize.transaction();
        try {
            const ref = await seedReferences(transaction);
            await expectRejectsInSavepoint(transaction, () => sequelize.query(
                "UPDATE \"inventories\" SET \"stock\" = -1 WHERE \"id\" = ?",
                { replacements: [ref.inventoryId], transaction },
            ));
            const reserve = (orderItemId: string | null, transferItemId: string | null, quantity: number, key: string) => insert(
                `INSERT INTO "inventory_reservations" (store_id, "inventory_id", "order_item_id", "transfer_receipt_item_id", "quantity", "idempotency_key", "created_at", "updated_at") VALUES (${HAPPYSHOP}, ?, ?, ?, ?, ?, statement_timestamp(), statement_timestamp())`,
                [ref.inventoryId, orderItemId, transferItemId, quantity, key], transaction,
            );
            await expectRejectsInSavepoint(transaction, () => reserve(null, null, 1, `none-${ref.token}`));
            await expectRejectsInSavepoint(transaction, () => reserve(ref.orderItemId, ref.transferItemId, 1, `both-${ref.token}`));
            await expectRejectsInSavepoint(transaction, () => reserve(ref.orderItemId, null, 0, `zero-${ref.token}`));
            await reserve(ref.orderItemId, null, 1, `hold-${ref.token}`);
            await expectRejectsInSavepoint(transaction, () => reserve(null, ref.transferItemId, 1, `hold-${ref.token}`));
            await reserve(null, ref.transferItemId, 1, `transfer-hold-${ref.token}`);
        } finally {
            await transaction.rollback();
        }
    });

    it("enforces transfer quantities, distinct branches and movement source", async () => {
        const transaction = await sequelize.transaction();
        try {
            const ref = await seedReferences(transaction);
            await expectRejectsInSavepoint(transaction, () => sequelize.query(
                "UPDATE \"transfer_receipt_items\" SET \"received_quantity\" = 4 WHERE \"id\" = ?",
                { replacements: [ref.transferItemId], transaction },
            ));
            await expectRejectsInSavepoint(transaction, () => insert(
                `INSERT INTO "stock_requests" (store_id, "code", "from_branch_id", "to_branch_id", "created_by_account_id", "created_at", "updated_at") VALUES (${HAPPYSHOP}, ?, ?, ?, ?, statement_timestamp(), statement_timestamp())`,
                [`BAD-${ref.token}`, ref.branchId, ref.branchId, ref.accountId], transaction,
            ));
            const movement = (delta: number, orderItemId: string | null, transferItemId: string | null, key: string) => insert(
                `INSERT INTO "inventory_movements" (store_id, "branch_id", "product_variant_id", "quantity_delta", "balance_after", "order_item_id", "transfer_receipt_item_id", "reason", "reference_type", "reference_id", "idempotency_key", "occurred_at", "created_at") VALUES (${HAPPYSHOP}, ?, ?, ?, 2, ?, ?, 'sale', 'order', 'test', ?, statement_timestamp(), statement_timestamp())`,
                [ref.branchId, ref.variantId, delta, orderItemId, transferItemId, key], transaction,
            );
            await expectRejectsInSavepoint(transaction, () => movement(0, ref.orderItemId, null, `zero-${ref.token}`));
            await expectRejectsInSavepoint(transaction, () => movement(-1, ref.orderItemId, ref.transferItemId, `both-${ref.token}`));
            await movement(-1, ref.orderItemId, null, `sale-${ref.token}`);
            await expectRejectsInSavepoint(transaction, () => movement(-1, ref.orderItemId, null, `sale-${ref.token}`));
        } finally {
            await transaction.rollback();
        }
    });
});
