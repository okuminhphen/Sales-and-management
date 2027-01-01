import { QueryTypes, type Transaction } from "sequelize";
import type { V2Persistence } from "../../../database/v2/persistence.js";
import { retryV2Transaction } from "../../../database/v2/transaction-retry.js";
import { invalidInput, RequestProblem } from "../../../shared/http/data-endpoint.js";
import type { StoreScope } from "../../stores/application/store-scope.js";
import type { Conversation, HistoryQuery, InboxMessage, InboxQuery, InboxReader } from "../application/shop-inbox.js";

type Summary = {
    id: string; customerId: string; name: string | null; needsReply: boolean; at: Date;
    seq: string; senderType: InboxMessage["senderType"]; preview: string; createdAt: Date;
};
const summary = `
    SELECT c.id, c.customer_id AS "customerId", p.full_name AS name, c.last_message_at AS at,
           c.last_message_seq > c.staff_handled_seq AS "needsReply", m.seq,
           m.sender_type AS "senderType", left(m.content, 120) AS preview, m.created_at AS "createdAt"
    FROM conversations c
    JOIN customers p ON p.store_id = c.store_id AND p.id = c.customer_id
    JOIN messages m ON m.store_id = c.store_id AND m.conversation_id = c.id AND m.seq = c.last_message_seq
    WHERE c.store_id = :storeId AND c.last_message_seq > 0`;

const conversation = (row: Summary): Conversation => ({
    id: row.id, customer: { id: row.customerId, name: row.name?.trim() || "Khách hàng" }, needsReply: row.needsReply,
    lastMessage: { seq: row.seq, senderType: row.senderType, preview: row.preview, createdAt: row.createdAt.toISOString() },
});
const missing = () => new RequestProblem(404, "CONVERSATION_NOT_FOUND");

export class ShopInboxRepository implements InboxReader {
    constructor(private readonly persistence: V2Persistence) {}

    async list({ storeId }: StoreScope, { filter, q, before, limit }: InboxQuery) {
        const rows = await this.persistence.sequelize.query<Summary>(`${summary}
            ${filter === "needs_reply" ? "AND c.last_message_seq > c.staff_handled_seq" : ""}
            ${q ? "AND strpos(lower(p.full_name), lower(:q)) > 0" : ""}
            ${before ? "AND (c.last_message_at, c.id) < (:at, :id)" : ""}
            ORDER BY c.last_message_at DESC, c.id DESC LIMIT :take`,
            { type: QueryTypes.SELECT, replacements: { storeId, q, ...before, take: limit + 1 } });
        const last = rows[limit - 1];
        return { conversations: rows.slice(0, limit).map(conversation),
            nextCursor: rows.length > limit && last ? last.at.toISOString() + "|" + last.id : null };
    }

    async count({ storeId }: StoreScope) {
        const [row] = await this.persistence.sequelize.query<{ needsReply: number }>(
            `SELECT count(*)::int AS "needsReply" FROM conversations
             WHERE store_id = ? AND last_message_seq > 0 AND last_message_seq > staff_handled_seq`,
            { replacements: [storeId], type: QueryTypes.SELECT });
        return row!;
    }

    private async read(storeId: string, id: string, transaction?: Transaction) {
        const [row] = await this.persistence.sequelize.query<Summary>(summary + " AND c.id = :id",
            { type: QueryTypes.SELECT, transaction, replacements: { storeId, id } });
        if (!row) throw missing();
        return conversation(row);
    }

    async history({ storeId }: StoreScope, id: string, { beforeSeq, limit }: HistoryQuery) {
        const conversation = await this.read(storeId, id);
        // Cap the page at the summary's sequence if a message arrives between the two reads.
        const rows = await this.persistence.sequelize.query<Omit<InboxMessage, "createdAt"> & { createdAt: Date }>(
            `SELECT m.id, m.seq, m.sender_type AS "senderType", e.full_name AS "senderName", m.content, m.created_at AS "createdAt"
             FROM messages m LEFT JOIN employees e ON e.store_id = m.store_id AND e.account_id = m.sender_account_id AND m.sender_type = 'staff'
             WHERE m.store_id = :storeId AND m.conversation_id = :id AND m.seq <= :last
               ${beforeSeq ? "AND m.seq < :beforeSeq" : ""}
             ORDER BY m.seq DESC LIMIT :take`,
            { type: QueryTypes.SELECT, replacements: { storeId, id, last: conversation.lastMessage.seq, beforeSeq, take: limit + 1 } });
        const messages = rows.slice(0, limit).reverse().map(row => ({ ...row, createdAt: row.createdAt.toISOString() }));
        return { conversation, messages, nextBeforeSeq: rows.length > limit ? messages[0]!.seq : null };
    }

    handled({ storeId }: StoreScope, id: string, seq: string) {
        return retryV2Transaction(() => this.persistence.inTransaction(async transaction => {
            const options = { transaction, replacements: { storeId, id, seq } };
            const [row] = await this.persistence.sequelize.query<{ last_message_seq: string }>(
                "SELECT last_message_seq FROM conversations WHERE store_id = :storeId AND id = :id FOR UPDATE",
                { ...options, type: QueryTypes.SELECT });
            if (!row || row.last_message_seq === "0") throw missing();
            if (BigInt(seq) > BigInt(row.last_message_seq)) throw invalidInput([{ path: ["seq"], code: "after_last_message" }]);
            await this.persistence.sequelize.query(
                `UPDATE conversations SET staff_handled_seq = :seq, updated_at = statement_timestamp()
                 WHERE store_id = :storeId AND id = :id AND staff_handled_seq < :seq`, options);
            return this.read(storeId, id, transaction);
        }));
    }
}
