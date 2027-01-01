import { createHash } from "node:crypto";
import { QueryTypes, type Transaction } from "sequelize";
import type { V2Persistence } from "../../../database/v2/persistence.js";
import { retryV2Transaction } from "../../../database/v2/transaction-retry.js";
import {
    serializeDatabaseEntityId,
    type EntityId,
} from "../../../shared/contracts/database-scalars.js";
import { invalidInput } from "../../../shared/http/data-endpoint.js";
import type { MessageInput } from "../application/shop-inbox.js";
import type { StoreScope } from "../../stores/application/store-scope.js";
import type {
    ConversationMessageV2Repository,
    CustomerMessageHistoryOutcome,
    CustomerMessageWriteOutcome,
    MessageHistoryPageV2,
    MessageViewV2,
} from "../application/conversation-message-v2.service.js";

const MAX_SIGNED_BIGINT = 9_223_372_036_854_775_807n;

type ConversationRow = { id: unknown; lastMessageSeq: unknown; status: unknown };
type MessageRow = {
    id: unknown;
    conversationId: unknown;
    seq: unknown;
    senderAccountId: unknown;
    senderType: unknown;
    requestHash?: unknown;
    content: unknown;
    createdAt: unknown;
};

type CustomerConversationInput = {
    accountId: EntityId;
    customerId: EntityId;
    conversationId: EntityId;
};

const toTimestamp = (value: unknown): string => {
    const date = value instanceof Date ? value : typeof value === "string" ? new Date(value) : null;
    if (!date || Number.isNaN(date.getTime())) throw new TypeError("Database message timestamp is invalid.");
    return date.toISOString();
};

const toCounter = (value: unknown, field: string): bigint => {
    if (typeof value === "number") {
        if (!Number.isSafeInteger(value) || value < 0) throw new TypeError(`Database ${field} is invalid.`);
        return BigInt(value);
    }
    if (typeof value !== "string" || !/^\d{1,19}$/.test(value)) {
        throw new TypeError(`Database ${field} is invalid.`);
    }
    const parsed = BigInt(value);
    if (parsed < 0n || parsed > MAX_SIGNED_BIGINT) throw new TypeError(`Database ${field} is invalid.`);
    return parsed;
};

const toMessage = (row: MessageRow): MessageViewV2 => {
    if (row.senderType !== "customer" && row.senderType !== "staff"
        && row.senderType !== "assistant" && row.senderType !== "system") {
        throw new TypeError("Database message sender type is invalid.");
    }
    if (typeof row.content !== "string" || row.content.trim().length === 0) {
        throw new TypeError("Database message content is invalid.");
    }
    const seq = toCounter(row.seq, "message sequence");
    if (seq <= 0n) throw new TypeError("Database message sequence is invalid.");
    return {
        id: serializeDatabaseEntityId(row.id),
        conversationId: serializeDatabaseEntityId(row.conversationId),
        seq: seq.toString(10),
        senderType: row.senderType,
        content: row.content,
        createdAt: toTimestamp(row.createdAt),
    };
};

const requestHash = (input: MessageInput, senderType: "customer" | "staff"): string => createHash("sha256")
    .update(JSON.stringify({
        senderType, accountId: input.accountId,
        conversationId: input.conversationId, content: input.content,
    }), "utf8")
    .digest("hex");

/** PostgreSQL source-of-truth writer for customer and staff messages; it never broadcasts or starts AI work. */
export class SequelizeConversationMessageV2Repository implements ConversationMessageV2Repository {
    constructor(private readonly persistence: V2Persistence) {}

    async sendCustomerMessage(scope: StoreScope, input: CustomerConversationInput & {
        dedupKey: string;
        content: string;
    }): Promise<CustomerMessageWriteOutcome> {
        return retryV2Transaction(() => this.persistence.inTransaction((transaction) =>
            this.sendCustomerMessageLocked(scope, input, transaction),
        ));
    }

    async listCustomerMessages(scope: StoreScope, input: CustomerConversationInput & {
        beforeSeq: EntityId | null;
        limit: number;
    }): Promise<CustomerMessageHistoryOutcome> {
        const conversation = await this.findOwnedConversation(scope, input);
        if (!conversation) return { kind: "conversation_not_found" };
        const rows = await this.persistence.sequelize.query<MessageRow>(
            `SELECT id, conversation_id AS "conversationId", seq, sender_account_id AS "senderAccountId",
                    sender_type AS "senderType", content, created_at AS "createdAt"
             FROM messages
             WHERE store_id = ? AND conversation_id = ? AND (? IS NULL OR seq < ?)
             ORDER BY seq DESC
             LIMIT ?`,
            { replacements: [scope.storeId, input.conversationId, input.beforeSeq, input.beforeSeq, input.limit + 1], type: QueryTypes.SELECT },
        );
        const hasMore = rows.length > input.limit;
        const selected = rows.slice(0, input.limit).map(toMessage);
        const nextBeforeSeq = hasMore ? selected[selected.length - 1]?.seq ?? null : null;
        const page: MessageHistoryPageV2 = {
            messages: selected.reverse(),
            nextBeforeSeq,
        };
        return { kind: "messages", page };
    }

    private async sendCustomerMessageLocked(
        scope: StoreScope,
        input: CustomerConversationInput & { dedupKey: string; content: string },
        transaction: Transaction,
    ): Promise<CustomerMessageWriteOutcome> {
        const conversation = await this.findOwnedConversation(scope, input, transaction, true);
        if (!conversation) return { kind: "conversation_not_found" };
        if (conversation.status !== "open") return { kind: "conversation_not_sendable" };

        return this.append(scope, input, transaction, conversation, "customer", true);
    }

    async sendStaffMessage(scope: StoreScope, input: MessageInput) {
        return retryV2Transaction(() => this.persistence.inTransaction(async transaction => {
            const db = this.persistence.sequelize;
            const [row] = await db.query<ConversationRow & { accountId: string | null; active: boolean; handled: string }>(
                `SELECT c.id, c.status, c.last_message_seq AS "lastMessageSeq", c.staff_handled_seq AS handled,
                        p.account_id AS "accountId", p.status = 'active' AS active
                 FROM conversations c JOIN customers p ON p.store_id = c.store_id AND p.id = c.customer_id
                 WHERE c.store_id = ? AND c.id = ? FOR UPDATE OF c, p`,
                { replacements: [scope.storeId, input.conversationId], transaction, type: QueryTypes.SELECT });
            if (!row) return { kind: "conversation_not_found" } as const;
            const [account] = await db.query<{ status: string }>("SELECT status FROM accounts WHERE id = ? FOR SHARE",
                { replacements: [row.accountId], transaction, type: QueryTypes.SELECT });
            const [staff] = await db.query<{ name: string }>(
                "SELECT full_name AS name FROM employees WHERE store_id = ? AND account_id = ?",
                { replacements: [scope.storeId, input.accountId], transaction, type: QueryTypes.SELECT });
            const sendable = row.status !== "closed" && row.active && account?.status === "active";
            const result = await this.append(scope, input, transaction, row, "staff", sendable, row.handled);
            return { ...result, senderName: staff?.name ?? null };
        }));
    }

    /** Both senders hold the conversation lock until the sequence and the message commit together. */
    private async append(scope: StoreScope, input: MessageInput, transaction: Transaction, conversation: ConversationRow,
        senderType: "staff" | "customer", sendable: boolean, handled = "0"): Promise<CustomerMessageWriteOutcome> {
        const hash = requestHash(input, senderType);
        const existing = await this.persistence.sequelize.query<MessageRow>(
            `SELECT id, conversation_id AS "conversationId", seq, sender_account_id AS "senderAccountId",
                    sender_type AS "senderType", request_hash AS "requestHash", content, created_at AS "createdAt"
             FROM messages WHERE store_id = ? AND conversation_id = ? AND dedup_key = ? FOR UPDATE`,
            { replacements: [scope.storeId, input.conversationId, input.dedupKey], transaction, type: QueryTypes.SELECT },
        );
        if (existing[0]) {
            if (existing[0].senderType !== senderType || String(existing[0].senderAccountId) !== input.accountId
                || existing[0].requestHash !== hash) return { kind: "deduplication_conflict" };
            return { kind: "message", message: toMessage(existing[0]), replayed: true };
        }

        if (!sendable) return { kind: "conversation_not_sendable" };
        const previousSeq = toCounter(conversation.lastMessageSeq, "conversation last message sequence");
        let through: string | null = null;
        if (senderType === "staff") {
            const seen = BigInt(input.seenSeq ?? "0");
            if (seen > previousSeq) throw invalidInput([{ path: ["seenSeq"], code: "after_last_message" }]);
            // A staff reply can pass intervening staff messages, but never an unseen customer message.
            const known = seen > BigInt(handled) ? seen : BigInt(handled);
            const pending = known < previousSeq && (await this.persistence.sequelize.query(
                `SELECT 1 FROM messages WHERE store_id = ? AND conversation_id = ? AND seq > ? AND sender_type = 'customer' LIMIT 1`,
                { replacements: [scope.storeId, input.conversationId, known.toString()], transaction, type: QueryTypes.SELECT })).length > 0;
            through = (pending ? known : previousSeq + 1n).toString();
        }
        const nextSeq = previousSeq + 1n;
        if (nextSeq > MAX_SIGNED_BIGINT) throw new RangeError("Conversation sequence is exhausted.");
        await this.persistence.sequelize.query(
            `INSERT INTO messages (
                store_id, conversation_id, seq, sender_account_id, sender_type, message_type, dedup_key,
                request_hash, reply_to_message_id, content, metadata, created_at
             ) VALUES ($1, $2, $3, $4, $5, 'text', $6, $7, NULL, $8, NULL, statement_timestamp())`,
            { bind: [scope.storeId, input.conversationId, nextSeq.toString(10), input.accountId, senderType, input.dedupKey, hash, input.content],
                transaction, type: QueryTypes.INSERT },
        );
        await this.persistence.sequelize.query(
            `UPDATE conversations
             SET last_message_seq = ?, staff_handled_seq = coalesce(?, staff_handled_seq),
                 last_message_at = statement_timestamp(), updated_at = statement_timestamp()
             WHERE store_id = ? AND id = ?`,
            { replacements: [nextSeq.toString(10), through, scope.storeId, input.conversationId], transaction, type: QueryTypes.UPDATE },
        );
        const stored = await this.persistence.sequelize.query<MessageRow>(
            `SELECT id, conversation_id AS "conversationId", seq, sender_account_id AS "senderAccountId",
                    sender_type AS "senderType", content, created_at AS "createdAt"
             FROM messages WHERE store_id = ? AND conversation_id = ? AND dedup_key = ? FOR UPDATE`,
            { replacements: [scope.storeId, input.conversationId, input.dedupKey], transaction, type: QueryTypes.SELECT },
        );
        if (!stored[0]) throw new Error("Database V2 did not persist the message.");
        return { kind: "message", message: toMessage(stored[0]), replayed: false };
    }

    private async findOwnedConversation(
        scope: StoreScope,
        input: CustomerConversationInput,
        transaction?: Transaction,
        lock = false,
    ): Promise<ConversationRow | null> {
        const rows = await this.persistence.sequelize.query<ConversationRow>(
            `SELECT conversations.id AS id, conversations.last_message_seq AS "lastMessageSeq", conversations.status AS status
             FROM conversations
             INNER JOIN customers ON customers.store_id = conversations.store_id AND customers.id = conversations.customer_id
             INNER JOIN accounts ON accounts.id = customers.account_id
             WHERE conversations.id = ? AND conversations.store_id = ? AND conversations.customer_id = ? AND customers.account_id = ?
               AND customers.status = 'active' AND accounts.status = 'active'
             ${lock ? "FOR UPDATE" : ""}`,
            { replacements: [input.conversationId, scope.storeId, input.customerId, input.accountId], transaction, type: QueryTypes.SELECT },
        );
        return rows[0] ?? null;
    }
}
