import { expectRejectsInSavepoint } from "./support/savepoint.js";
import { insertedId } from "../../src/database/v2/inserted-id.js";
import { randomUUID } from "node:crypto";
import { QueryTypes, Sequelize, type Transaction } from "sequelize";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { env } from "../../src/config/env.js";
import { runV2Migrations } from "../../src/database/v2/migrate.js";
import { HAPPYSHOP } from "./support/happyshop.js";

const runDatabaseV2Tests = process.env.RUN_DATABASE_V2_TESTS === "true";

describe.skipIf(!runDatabaseV2Tests)("Database V2 fulfillment on PostgreSQL", () => {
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

    const seedOrder = async (transaction: Transaction) => {
        const token = randomUUID().slice(0, 8);
        const accountId = await insert(
            "INSERT INTO \"accounts\" (\"email\", \"status\", \"created_at\", \"updated_at\") VALUES (?, 'active', statement_timestamp(), statement_timestamp())",
            [`fulfillment-${token}@example.invalid`], transaction,
        );
        const customerId = await insert(
            `INSERT INTO "customers" (store_id, "account_id", "created_at", "updated_at") VALUES (${HAPPYSHOP}, ?, statement_timestamp(), statement_timestamp())`,
            [accountId], transaction,
        );
        const branchId = await insert(
            `INSERT INTO "branches" (store_id, "code", "name", "address", "created_at", "updated_at") VALUES (${HAPPYSHOP}, ?, 'Fulfillment test', 'Test address', statement_timestamp(), statement_timestamp())`,
            [`FUL-${token.toUpperCase()}`], transaction,
        );
        const orderId = await insert(
            `INSERT INTO "orders" (store_id, "code", "checkout_key", "customer_id", "fulfillment_branch_id", "channel", "fulfillment_type", "subtotal_amount", "total_amount", "placed_at", "created_at", "updated_at") VALUES (${HAPPYSHOP}, ?, ?, ?, ?, 'online', 'delivery', '100.0000', '100.0000', statement_timestamp(), statement_timestamp(), statement_timestamp())`,
            [`ORDER-${token.toUpperCase()}`, `checkout-${randomUUID()}`, customerId, branchId], transaction,
        );
        const orderItemId = await insert(
            `INSERT INTO "order_items" (store_id, "order_id", "sku_snapshot", "product_name_snapshot", "options_snapshot", "unit_price", "quantity", "line_total", "created_at") VALUES (${HAPPYSHOP}, ?, 'SKU-SNAPSHOT', 'Product snapshot', '[{"code":"size","label":"Cỡ","value":"M"}]', '100.0000', 1, '100.0000', statement_timestamp())`,
            [orderId], transaction,
        );
        const paymentMethodId = await insert(
            "INSERT INTO \"payment_methods\" (\"code\", \"name\", \"created_at\", \"updated_at\") VALUES (?, 'Fulfillment test', statement_timestamp(), statement_timestamp())",
            [`method-${token}`.toUpperCase()], transaction,
        );
        const paymentId = await insert(
            `INSERT INTO "payments" (store_id, "order_id", "payment_method_id", "provider", "merchant_reference", "amount", "status", "paid_at", "created_at", "updated_at") VALUES (${HAPPYSHOP}, ?, ?, 'fake', ?, '100.0000', 'completed', statement_timestamp(), statement_timestamp(), statement_timestamp())`,
            [orderId, paymentMethodId, `merchant-${token}`], transaction,
        );
        return { token, accountId, branchId, orderId, orderItemId, paymentId };
    };

    it("creates five fulfillment tables with foreign keys", async () => {
        const tables = await sequelize.query<{ tableName: string }>(
            "SELECT table_name AS \"tableName\" FROM information_schema.tables WHERE table_schema = current_schema() AND table_name IN ('shipments', 'shipment_events', 'returns', 'return_items', 'refunds')",
            { type: QueryTypes.SELECT },
        );
        expect(tables).toHaveLength(5);
        const expectedForeignKeys = { shipments: 2, shipment_events: 2, returns: 6, return_items: 3, refunds: 6 };
        for (const [table, count] of Object.entries(expectedForeignKeys)) {
            const foreignKeys = await sequelize.query<{ constraintName: string }>(
                "SELECT DISTINCT kcu.table_name, kcu.constraint_name AS \"constraintName\" FROM information_schema.key_column_usage kcu JOIN information_schema.table_constraints tc ON tc.constraint_schema = kcu.constraint_schema AND tc.constraint_name = kcu.constraint_name AND tc.constraint_type = 'FOREIGN KEY' WHERE kcu.table_schema = current_schema() AND kcu.table_name = ?",
                { replacements: [table], type: QueryTypes.SELECT },
            );
            expect(foreignKeys).toHaveLength(count);
        }
    });

    it("enforces shipment recipient, COD, delivery state and provider idempotency", async () => {
        const transaction = await sequelize.transaction();
        try {
            const references = await seedOrder(transaction);
            const ship = (orderId: string, requestKey: string, providerOrderId: string) =>
                insert(
                    `INSERT INTO "shipments" (store_id, "order_id", "provider", "provider_request_key", "provider_order_id", "recipient_name", "recipient_phone", "shipping_address", "status", "cod_amount", "delivered_at", "created_at", "updated_at") VALUES (${HAPPYSHOP}, ?, 'fake', ?, ?, 'Test recipient', '0900000000', 'Test address', 'pending', '0.0000', NULL, statement_timestamp(), statement_timestamp())`,
                    [orderId, requestKey, providerOrderId], transaction,
                );
            const shipmentId = await ship(references.orderId, `request-${references.token}`, `provider-${references.token}`);
            await expectRejectsInSavepoint(transaction, () => ship(references.orderId, `request-other-${references.token}`, `provider-other-${references.token}`));
            const secondOrder = await seedOrder(transaction);
            await expectRejectsInSavepoint(transaction, () => ship(secondOrder.orderId, `request-${references.token}`, `provider-2-${references.token}`));
            await expectRejectsInSavepoint(transaction, () => ship(secondOrder.orderId, `request-2-${references.token}`, `provider-${references.token}`));
            await expectRejectsInSavepoint(transaction, () => sequelize.query(
                "UPDATE \"shipments\" SET \"recipient_name\" = '   ' WHERE \"id\" = ?",
                { replacements: [shipmentId], transaction },
            ));
            await expectRejectsInSavepoint(transaction, () => sequelize.query(
                "UPDATE \"shipments\" SET \"cod_amount\" = '-1.0000' WHERE \"id\" = ?",
                { replacements: [shipmentId], transaction },
            ));
            await expectRejectsInSavepoint(transaction, () => sequelize.query(
                "UPDATE \"shipments\" SET \"status\" = 'delivered' WHERE \"id\" = ?",
                { replacements: [shipmentId], transaction },
            ));
            const addEvent = (eventKey: string) => insert(
                `INSERT INTO "shipment_events" (store_id, "shipment_id", "event_key", "status", "occurred_at", "received_at") VALUES (${HAPPYSHOP}, ?, ?, 'booked', statement_timestamp(), statement_timestamp())`,
                [shipmentId, eventKey], transaction,
            );
            await addEvent("event-1");
            await expectRejectsInSavepoint(transaction, () => addEvent("event-1"));
        } finally {
            await transaction.rollback();
        }
    });

    it("enforces return item quantities and duplicate item protection", async () => {
        const transaction = await sequelize.transaction();
        try {
            const references = await seedOrder(transaction);
            const returnId = await insert(
                `INSERT INTO "returns" (store_id, "code", "request_key", "order_id", "receiving_branch_id", "reason", "created_at", "updated_at") VALUES (${HAPPYSHOP}, ?, ?, ?, ?, 'Damaged', statement_timestamp(), statement_timestamp())`,
                [`RETURN-${references.token}`, `return-${references.token}`, references.orderId, references.branchId], transaction,
            );
            const addItem = (requested: number, approved: number, received: number, restocked: number, refund: string) => insert(
                `INSERT INTO "return_items" (store_id, "return_id", "order_item_id", "requested_quantity", "approved_quantity", "received_quantity", "restocked_quantity", "approved_refund_amount", "created_at", "updated_at") VALUES (${HAPPYSHOP}, ?, ?, ?, ?, ?, ?, ?, statement_timestamp(), statement_timestamp())`,
                [returnId, references.orderItemId, requested, approved, received, restocked, refund], transaction,
            );
            await expectRejectsInSavepoint(transaction, () => addItem(1, 2, 0, 0, "0.0000"));
            await expectRejectsInSavepoint(transaction, () => addItem(1, 1, 1, 2, "0.0000"));
            await expectRejectsInSavepoint(transaction, () => addItem(1, 1, 1, 1, "-1.0000"));
            await addItem(1, 1, 1, 1, "100.0000");
            await expectRejectsInSavepoint(transaction, () => addItem(1, 1, 1, 1, "100.0000"));
        } finally {
            await transaction.rollback();
        }
    });

    it("enforces refund money, completion timestamp and idempotency", async () => {
        const transaction = await sequelize.transaction();
        try {
            const references = await seedOrder(transaction);
            const addRefund = (key: string, amount: string, status = "pending", completedAt: string | null = null) => insert(
                `INSERT INTO "refunds" (store_id, "payment_id", "idempotency_key", "amount", "status", "reason", "completed_at", "created_at", "updated_at") VALUES (${HAPPYSHOP}, ?, ?, ?, ?, 'Customer return', ?, statement_timestamp(), statement_timestamp())`,
                [references.paymentId, key, amount, status, completedAt], transaction,
            );
            await addRefund(`refund-${references.token}`, "20.0000");
            await expectRejectsInSavepoint(transaction, () => addRefund(`refund-${references.token}`, "20.0000"));
            await expectRejectsInSavepoint(transaction, () => addRefund(`zero-${references.token}`, "0.0000"));
            await expectRejectsInSavepoint(transaction, () => addRefund(`completed-${references.token}`, "20.0000", "completed"));
        } finally {
            await transaction.rollback();
        }
    });
});
