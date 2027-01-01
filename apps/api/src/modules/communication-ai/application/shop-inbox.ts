import { createHash } from "node:crypto";
import { serializeEntityId, type EntityId } from "../../../shared/contracts/database-scalars.js";
import { RequestProblem } from "../../../shared/http/data-endpoint.js";
import { hasStorePermission, type V2AccessContext } from "../../identity-access/application/access-context.js";
import type { StoreScope } from "../../stores/application/store-scope.js";
import type { CustomerMessageWriteOutcome, MessageViewV2 } from "./conversation-message-v2.service.js";

export type Conversation = {
    id: string; customer: { id: string; name: string }; needsReply: boolean;
    lastMessage: Pick<MessageViewV2, "seq" | "senderType" | "createdAt"> & { preview: string };
};
export type InboxMessage = Omit<MessageViewV2, "conversationId"> & { senderName: string | null };
export type InboxQuery = { filter: "all" | "needs_reply"; q: string; limit: number; before?: { at: string; id: string } };
export type HistoryQuery = { beforeSeq?: string; limit: number };
export type MessageInput = { accountId: EntityId; conversationId: EntityId; dedupKey: string; content: string; seenSeq?: string };
export interface InboxReader {
    list(scope: StoreScope, query: InboxQuery): Promise<{ conversations: Conversation[]; nextCursor: string | null }>;
    count(scope: StoreScope): Promise<{ needsReply: number }>;
    history(scope: StoreScope, id: string, query: HistoryQuery): Promise<{
        conversation: Conversation; messages: InboxMessage[]; nextBeforeSeq: string | null;
    }>;
    handled(scope: StoreScope, id: string, seq: string): Promise<Conversation>;
}

export const inboxActor = (context: V2AccessContext): V2AccessContext => {
    if (!hasStorePermission(context, "conversation.manage.branch")) throw new RequestProblem(403, "FORBIDDEN");
    return context;
};

export class StaffReplies {
    constructor(private readonly writer: {
        sendStaffMessage(scope: StoreScope, input: MessageInput): Promise<CustomerMessageWriteOutcome & { senderName?: string | null }>;
    }, private readonly publish: (scope: StoreScope, message: MessageViewV2) => void | Promise<void>) {}

    async send(context: V2AccessContext, id: string, body: { clientMessageId: string; content: string; seenSeq?: string }) {
        const accountId = serializeEntityId(context.accountId);
        // '/' is outside the customer key alphabet. Staff members can independently generate the same client key.
        const dedupKey = "staff/" + createHash("sha256").update(accountId + "/" + body.clientMessageId).digest("hex");
        const result = await this.writer.sendStaffMessage(context, { accountId, conversationId: serializeEntityId(id),
            content: body.content, seenSeq: body.seenSeq, dedupKey });
        if (result.kind === "conversation_not_found") throw new RequestProblem(404, "CONVERSATION_NOT_FOUND");
        if (result.kind === "conversation_not_sendable") throw new RequestProblem(409, "CONVERSATION_NOT_SENDABLE");
        if (result.kind !== "message") throw new RequestProblem(409, "MESSAGE_DEDUPLICATION_CONFLICT");
        if (!result.replayed) {
            try { await this.publish(context, result.message); }
            catch { /* History recovers a missed event. The write has already committed. */ }
        }
        const { conversationId: _, ...message } = result.message;
        return { message: { ...message, senderName: result.senderName ?? null }, replayed: result.replayed };
    }
}
