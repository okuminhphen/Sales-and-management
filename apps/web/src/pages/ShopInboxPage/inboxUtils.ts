import { parseV2EntityId } from "../../services/database-v2.contract";
import type { InboxConversation, InboxMessage, InboxSenderType } from "../../services/shopInboxService";

export const MAX_REPLY_LENGTH = 5000;

export type DraftState = {
  text: string;
  pending: { content: string; clientMessageId: string } | null;
  error: string | null;
};

export const EMPTY_DRAFT: DraftState = { text: "", pending: null, error: null };

export const senderLabel = (senderType: InboxSenderType, senderName?: string | null): string => {
  switch (senderType) {
    case "customer": return "Khách hàng";
    case "staff": return senderName?.trim() ? `Cửa hàng · ${senderName.trim()}` : "Cửa hàng";
    case "assistant": return "Trợ lý";
    case "system": return "Hệ thống";
  }
};

export const previewSenderPrefix = (senderType: InboxSenderType): string => {
  switch (senderType) {
    case "customer": return "Khách";
    case "staff": return "Cửa hàng";
    case "assistant": return "Trợ lý";
    case "system": return "Hệ thống";
  }
};

export const seqAsBigInt = (seq: string): bigint => {
  const valid = parseV2EntityId(seq);
  return valid ? BigInt(valid) : 0n;
};

export const mergeSortedMessages = (
  current: readonly InboxMessage[],
  incoming: readonly InboxMessage[],
): InboxMessage[] => {
  const byId = new Map<string, InboxMessage>();
  for (const msg of current) byId.set(msg.id, msg);
  for (const msg of incoming) byId.set(msg.id, msg);
  return [...byId.values()].sort((left, right) => {
    const a = seqAsBigInt(left.seq);
    const b = seqAsBigInt(right.seq);
    return a < b ? -1 : a > b ? 1 : 0;
  });
};

export const highestMessageSeq = (messages: readonly InboxMessage[]): string | undefined => {
  let highest: InboxMessage | undefined;
  let highestValue = 0n;
  for (const msg of messages) {
    const value = seqAsBigInt(msg.seq);
    if (value >= highestValue) {
      highestValue = value;
      highest = msg;
    }
  }
  return highest?.seq;
};

export const lowestMessageSeq = (messages: readonly InboxMessage[]): bigint | null => {
  let lowest: bigint | null = null;
  for (const msg of messages) {
    const value = seqAsBigInt(msg.seq);
    if (lowest === null || value < lowest) lowest = value;
  }
  return lowest;
};

export const applyThreadRefresh = (
  current: readonly InboxMessage[],
  incoming: readonly InboxMessage[],
  incomingNextBeforeSeq: string | null,
  currentNextBeforeSeq: string | null,
): { messages: InboxMessage[]; nextBeforeSeq: string | null } => {
  const currentMax = highestMessageSeq(current);
  const incomingMin = lowestMessageSeq(incoming);
  if (currentMax && incomingMin !== null && incomingMin > seqAsBigInt(currentMax) + 1n) {
    return { messages: mergeSortedMessages([], incoming), nextBeforeSeq: incomingNextBeforeSeq };
  }
  return {
    messages: mergeSortedMessages(current, incoming),
    nextBeforeSeq: current.length === 0 ? incomingNextBeforeSeq : currentNextBeforeSeq,
  };
};

export const mergeConversationPages = (
  current: readonly InboxConversation[],
  incoming: readonly InboxConversation[],
): InboxConversation[] => {
  const byId = new Map<string, InboxConversation>();
  for (const item of current) byId.set(item.id, item);
  for (const item of incoming) byId.set(item.id, item);
  return [...byId.values()];
};

export const patchConversationAfterReply = (
  conversation: InboxConversation,
  message: InboxMessage,
): InboxConversation => ({
  ...conversation,
  needsReply: false,
  lastMessage: { seq: message.seq, senderType: message.senderType, preview: message.content, createdAt: message.createdAt },
});

export const applyConversationListUpdate = (
  list: readonly InboxConversation[],
  filter: "needs_reply" | "all",
  updated: InboxConversation,
): InboxConversation[] =>
  filter === "needs_reply" && !updated.needsReply
    ? list.filter((item) => item.id !== updated.id)
    : list.map((item) => (item.id === updated.id ? updated : item));

export const newClientMessageId = (): string =>
  `shop-reply:${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;
