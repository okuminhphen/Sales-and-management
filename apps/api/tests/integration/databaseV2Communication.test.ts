import { expectRejectsInSavepoint } from "./support/savepoint.js";
import { insertedId } from "../../src/database/v2/inserted-id.js";
import { randomUUID } from "node:crypto";
import { QueryTypes, Sequelize, type Transaction } from "sequelize";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { env } from "../../src/config/env.js";
import { runV2Migrations } from "../../src/database/v2/migrate.js";
import { HAPPYSHOP, HAPPYSHOP_PROFILE } from "./support/happyshop.js";

const runDatabaseV2Tests = process.env.RUN_DATABASE_V2_TESTS === "true";

describe.skipIf(!runDatabaseV2Tests)("Database V2 communication on PostgreSQL", () => {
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
            [`chat-${token}@example.invalid`], transaction,
        );
        const customerId = await insert(
            `INSERT INTO "customers" (store_id, "account_id", "created_at", "updated_at") VALUES (${HAPPYSHOP}, ?, statement_timestamp(), statement_timestamp())`,
            [accountId], transaction,
        );
        const categoryId = await insert(
            `INSERT INTO "categories" (store_id, catalog_profile_id, "code", "name", "slug", "created_at", "updated_at") VALUES (${HAPPYSHOP}, ${HAPPYSHOP_PROFILE}, ?, 'Chat', ?, statement_timestamp(), statement_timestamp())`,
            [`CAT-${token.toUpperCase()}`, `chat-${token}`], transaction,
        );
        const productId = await insert(
            `INSERT INTO "products" (store_id, "category_id", "name", "slug", "base_price", "created_at", "updated_at") VALUES (${HAPPYSHOP}, ?, 'Chat', ?, '100.0000', statement_timestamp(), statement_timestamp())`,
            [categoryId, `product-${token}`], transaction,
        );
        const conversationId = await insert(
            `INSERT INTO "conversations" (store_id, "customer_id", "mode_changed_at", "created_at", "updated_at") VALUES (${HAPPYSHOP}, ?, statement_timestamp(), statement_timestamp(), statement_timestamp())`,
            [customerId], transaction,
        );
        return { token, accountId, customerId, productId, conversationId };
    };

    const addMessage = (
        transaction: Transaction,
        conversationId: string,
        accountId: string | null,
        seq: number,
        dedup: string,
        senderType = "customer",
        content = "Test message",
    ) => insert(
        `INSERT INTO "messages" (store_id, "conversation_id", "seq", "sender_account_id", "sender_type", "dedup_key", "request_hash", "content", "created_at") VALUES (${HAPPYSHOP}, ?, ?, ?, ?, ?, ?, ?, statement_timestamp())`,
        [conversationId, seq, accountId, senderType, dedup, "a".repeat(64), content], transaction,
    );

    it("creates nine tables and all 32 typed foreign keys", async () => {
        const tables = await sequelize.query<{ tableName: string }>(
            "SELECT table_name AS \"tableName\" FROM information_schema.tables WHERE table_schema = current_schema() AND table_name IN ('conversations', 'messages', 'conversation_events', 'conversation_read_states', 'assistant_runs', 'notifications', 'behavior_events', 'customer_product_stats', 'outbox_events')",
            { type: QueryTypes.SELECT },
        );
        expect(tables).toHaveLength(9);
        const foreignKeys = await sequelize.query<{ constraintName: string }>(
            "SELECT DISTINCT kcu.table_name, kcu.constraint_name AS \"constraintName\" FROM information_schema.key_column_usage kcu JOIN information_schema.table_constraints tc ON tc.constraint_schema = kcu.constraint_schema AND tc.constraint_name = kcu.constraint_name AND tc.constraint_type = 'FOREIGN KEY' WHERE kcu.table_schema = current_schema() AND kcu.table_name IN ('conversations', 'messages', 'conversation_events', 'conversation_read_states', 'assistant_runs', 'notifications', 'behavior_events', 'customer_product_stats', 'outbox_events')",
            { type: QueryTypes.SELECT },
        );
        expect(foreignKeys).toHaveLength(32);
    });

    it("enforces chat ownership, message sender identity and deduplication", async () => {
        const transaction = await sequelize.transaction();
        try {
            const ref = await seedReferences(transaction);
            const update = (sql: string) => sequelize.query(sql, {
                replacements: [ref.conversationId], transaction,
            });
            await expectRejectsInSavepoint(transaction, () => update("UPDATE \"conversations\" SET \"reply_mode\" = 'human' WHERE \"id\" = ?"));
            await expectRejectsInSavepoint(transaction, () => update("UPDATE \"conversations\" SET \"status\" = 'waiting_staff' WHERE \"id\" = ?"));
            await expectRejectsInSavepoint(transaction, () => update("UPDATE \"conversations\" SET \"status\" = 'closed' WHERE \"id\" = ?"));
            await addMessage(transaction, ref.conversationId, ref.accountId, 1, "customer-1");
            await expectRejectsInSavepoint(transaction, () => addMessage(transaction, ref.conversationId, ref.accountId, 1, "customer-2"));
            await expectRejectsInSavepoint(transaction, () => addMessage(transaction, ref.conversationId, ref.accountId, 2, "customer-1"));
            await expectRejectsInSavepoint(transaction, () => addMessage(transaction, ref.conversationId, null, 2, "missing-actor"));
            await expectRejectsInSavepoint(transaction, () => addMessage(transaction, ref.conversationId, ref.accountId, 2, "empty-content", "customer", "   "));
        } finally {
            await transaction.rollback();
        }
    });

    it("enforces control command deduplication and assistant run lease/schedule", async () => {
        const transaction = await sequelize.transaction();
        try {
            const ref = await seedReferences(transaction);
            const messageId = await addMessage(transaction, ref.conversationId, ref.accountId, 1, "trigger-1");
            const addEvent = (command: string, version: number) => insert(
                `INSERT INTO "conversation_events" (store_id, "conversation_id", "event_type", "to_mode", "to_status", "version_after", "command_key", "request_hash", "created_at") VALUES (${HAPPYSHOP}, ?, 'created', 'paused', 'open', ?, ?, ?, statement_timestamp())`,
                [ref.conversationId, version, command, "b".repeat(64)], transaction,
            );
            await addEvent("create", 0);
            await expectRejectsInSavepoint(transaction, () => addEvent("create", 0));
            await expectRejectsInSavepoint(transaction, () => addEvent("new-command", 0));
            const addRun = (nextAttemptAt: string | null, status = "queued") => insert(
                `INSERT INTO "assistant_runs" (store_id, "conversation_id", "trigger_message_id", "expected_version", "context_last_seq", "status", "next_attempt_at", "created_at") VALUES (${HAPPYSHOP}, ?, ?, 0, 1, ?, ?, statement_timestamp())`,
                [ref.conversationId, messageId, status, nextAttemptAt], transaction,
            );
            await expectRejectsInSavepoint(transaction, () => addRun(null));
            await expectRejectsInSavepoint(transaction, () => addRun(null, "generating"));
            await addRun("2026-09-24 00:00:00");
            await expectRejectsInSavepoint(transaction, () => addRun("2026-09-24 00:00:00"));
        } finally {
            await transaction.rollback();
        }
    });

    it("deduplicates customer product stats and outbox event IDs", async () => {
        const transaction = await sequelize.transaction();
        try {
            const ref = await seedReferences(transaction);
            const addStat = () => insert(
                `INSERT INTO "customer_product_stats" (store_id, "customer_id", "product_id", "updated_at") VALUES (${HAPPYSHOP}, ?, ?, statement_timestamp())`,
                [ref.customerId, ref.productId], transaction,
            );
            await addStat();
            await expectRejectsInSavepoint(transaction, () => addStat());
            const eventId = randomUUID();
            const addOutbox = () => insert(
                `INSERT INTO "outbox_events" (store_id, "event_id", "event_type", "aggregate_type", "aggregate_id", "payload", "occurred_at", "created_at", "updated_at") VALUES (${HAPPYSHOP}, ?, 'product.updated', 'product', ?, '{}', statement_timestamp(), statement_timestamp(), statement_timestamp())`,
                [eventId, ref.productId], transaction,
            );
            await addOutbox();
            await expectRejectsInSavepoint(transaction, () => addOutbox());
        } finally {
            await transaction.rollback();
        }
    });
});
