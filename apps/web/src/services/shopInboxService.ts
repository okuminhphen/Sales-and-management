import { isAxiosError, type AxiosResponse } from "axios";

import { adminApi } from "../middlewares/axiosConfig";
import { parseV2EntityId } from "./database-v2.contract";

export type InboxSenderType = "customer" | "staff" | "assistant" | "system";
export type InboxFilter = "needs_reply" | "all";

export type InboxConversation = {
  id: string;
  customer: { id: string; name: string };
  lastMessage: {
    seq: string;
    senderType: InboxSenderType;
    preview: string;
    createdAt: string;
  };
  needsReply: boolean;
};

export type InboxMessage = {
  id: string;
  seq: string;
  senderType: InboxSenderType;
  senderName: string | null;
  content: string;
  createdAt: string;
};

export type InboxConversationPage = {
  conversations: InboxConversation[];
  nextCursor: string | null;
};

export type InboxMessagePage = {
  conversation: InboxConversation;
  messages: InboxMessage[];
  nextBeforeSeq: string | null;
};

export type SendShopReplyInput = {
  clientMessageId: string;
  content: string;
  seenSeq?: string;
};

const SENDERS = new Set<InboxSenderType>(["customer", "staff", "assistant", "system"]);
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isDateText = (value: unknown): value is string =>
  typeof value === "string" && Number.isFinite(Date.parse(value));
const isSender = (value: unknown): value is InboxSenderType =>
  typeof value === "string" && SENDERS.has(value as InboxSenderType);

export const isInboxConversation = (value: unknown): value is InboxConversation => {
  if (!isRecord(value)) return false;
  const { id, customer, lastMessage, needsReply } = value;
  if (!parseV2EntityId(id) || typeof needsReply !== "boolean") return false;
  if (!isRecord(customer) || !parseV2EntityId(customer.id) || typeof customer.name !== "string") return false;
  if (!isRecord(lastMessage)) return false;
  return (
    Boolean(parseV2EntityId(lastMessage.seq)) &&
    isSender(lastMessage.senderType) &&
    typeof lastMessage.preview === "string" &&
    isDateText(lastMessage.createdAt)
  );
};

export const isInboxMessage = (value: unknown): value is InboxMessage => {
  if (!isRecord(value)) return false;
  return (
    Boolean(parseV2EntityId(value.id)) &&
    Boolean(parseV2EntityId(value.seq)) &&
    isSender(value.senderType) &&
    (value.senderName === null || typeof value.senderName === "string") &&
    typeof value.content === "string" &&
    isDateText(value.createdAt)
  );
};

const readData = ({ data }: AxiosResponse<{ data?: unknown }>): unknown => {
  if (!isRecord(data) || data.data === undefined) throw new TypeError("Invalid shop inbox response");
  return data.data;
};

const requireId = (value: string, label: string): string => {
  const id = parseV2EntityId(value);
  if (!id) throw new TypeError(`Invalid ${label}`);
  return id;
};

export async function listShopConversations(
  query: { filter: InboxFilter; q?: string; before?: string; limit?: number },
  signal?: AbortSignal,
): Promise<InboxConversationPage> {
  const params: Record<string, string | number> = {
    filter: query.filter,
    q: query.q?.trim() ?? "",
    limit: query.limit ?? 20,
  };
  if (query.before) params.before = query.before;
  const payload = readData(await adminApi.get<{ data?: unknown }>("/conversations", { params, signal }));
  if (!isRecord(payload) || !Array.isArray(payload.conversations) || !payload.conversations.every(isInboxConversation)) {
    throw new TypeError("Invalid conversation list payload");
  }
  const nextCursor = payload.nextCursor;
  if (nextCursor !== null && typeof nextCursor !== "string") {
    throw new TypeError("Invalid conversation list cursor");
  }
  return { conversations: payload.conversations, nextCursor };
}

export async function getShopInboxCount(signal?: AbortSignal): Promise<number> {
  const payload = readData(await adminApi.get<{ data?: unknown }>("/conversations/count", { signal }));
  if (!isRecord(payload) || typeof payload.needsReply !== "number" || !Number.isSafeInteger(payload.needsReply) || payload.needsReply < 0) {
    throw new TypeError("Invalid conversation count payload");
  }
  return payload.needsReply;
}

export async function getShopConversationMessages(
  conversationId: string,
  beforeSeq?: string,
  signal?: AbortSignal,
): Promise<InboxMessagePage> {
  const id = requireId(conversationId, "conversation ID");
  const params: Record<string, string | number> = { limit: 30 };
  if (beforeSeq !== undefined) params.beforeSeq = requireId(beforeSeq, "beforeSeq cursor");
  const payload = readData(await adminApi.get<{ data?: unknown }>(`/conversations/${id}/messages`, { params, signal }));
  if (
    !isRecord(payload) ||
    !isInboxConversation(payload.conversation) ||
    !Array.isArray(payload.messages) ||
    !payload.messages.every(isInboxMessage)
  ) {
    throw new TypeError("Invalid conversation messages payload");
  }
  const nextBeforeSeq = payload.nextBeforeSeq;
  if (nextBeforeSeq !== null && !parseV2EntityId(nextBeforeSeq)) {
    throw new TypeError("Invalid message pagination cursor");
  }
  return { conversation: payload.conversation, messages: payload.messages, nextBeforeSeq: nextBeforeSeq as string | null };
}

export async function sendShopReply(conversationId: string, body: SendShopReplyInput): Promise<InboxMessage> {
  const id = requireId(conversationId, "conversation ID");
  const payload = readData(await adminApi.post<{ data?: unknown }>(`/conversations/${id}/messages`, body));
  if (!isInboxMessage(payload)) throw new TypeError("Invalid reply message payload");
  return payload;
}

export async function markShopConversationHandled(conversationId: string, seq: string): Promise<InboxConversation> {
  const id = requireId(conversationId, "conversation ID");
  const validSeq = requireId(seq, "handled sequence");
  const payload = readData(await adminApi.put<{ data?: unknown }>(`/conversations/${id}/handled`, { seq: validSeq }));
  if (!isInboxConversation(payload)) throw new TypeError("Invalid handled conversation payload");
  return payload;
}

const ERROR_MESSAGES: Readonly<Record<string, string>> = {
  FORBIDDEN: "Bạn không có quyền truy cập hộp thư của cửa hàng.",
  CONVERSATION_NOT_FOUND: "Không tìm thấy hội thoại này.",
  CONVERSATION_NOT_SENDABLE: "Khách này hiện không nhận được tin nhắn.",
  INVALID_INPUT: "Nội dung tin nhắn không hợp lệ. Hãy kiểm tra lại.",
  RATE_LIMITED: "Bạn gửi thao tác quá nhanh. Hãy chờ một chút rồi thử lại.",
};

export const shopInboxProblem = (error: unknown, fallback: string): string => {
  const response = isAxiosError<{ error?: { code?: string } }>(error) ? error.response : undefined;
  const code = typeof response?.data?.error?.code === "string" ? response.data.error.code : undefined;
  if (code && Object.hasOwn(ERROR_MESSAGES, code)) return ERROR_MESSAGES[code];
  if (response?.status === 401) return "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.";
  if (response?.status === 403) return ERROR_MESSAGES.FORBIDDEN;
  if (response?.status === 404) return ERROR_MESSAGES.CONVERSATION_NOT_FOUND;
  if (response?.status === 429) return ERROR_MESSAGES.RATE_LIMITED;
  if (response?.status && response.status >= 500) return "Dịch vụ tạm thời không khả dụng. Vui lòng thử lại sau.";
  return fallback;
};
