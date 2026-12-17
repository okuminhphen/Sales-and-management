import { customerApi as axios } from "../middlewares/axiosConfig";
import type { ApiEnvelope, EntityId, RequestPayload } from "../types/http";
import { parseV2EntityId } from "./database-v2.contract";

export interface ConversationDto {
  id: string;
  status: string;
  replyMode: string;
  createdAt: string;
  lastMessageAt: string | null;
  created: boolean;
}

export interface ChatMessageDto {
  id: string;
  conversationId: string;
  seq: string;
  senderType: "customer" | "staff" | "assistant" | "system";
  message: string;
  createdAt: string;
}

export type ChatHistoryPage = ApiEnvelope<ChatMessageDto[]> & {
  pagination?: { nextBeforeSeq: string | null };
};

// Conversation APIs
const createConversation = () => {
  return axios.post<ApiEnvelope<ConversationDto>>("/conversation/create", {});
};

// Message APIs
const sendMessage = (conversationId: EntityId, data: RequestPayload) => {
  if (!parseV2EntityId(conversationId)) throw new TypeError("Invalid conversation ID");
  return axios.post(`/message/send/${conversationId}`, data);
};

const getMessages = (conversationId: EntityId, beforeSeq?: string) => {
  if (!parseV2EntityId(conversationId)) throw new TypeError("Invalid conversation ID");
  if (beforeSeq !== undefined && !parseV2EntityId(beforeSeq)) throw new TypeError("Invalid message history cursor");
  return axios.get<ChatHistoryPage>(`/message/get/${conversationId}`, { params: { limit: 50, ...(beforeSeq === undefined ? {} : { beforeSeq }) } });
};

export {
  createConversation,
  sendMessage,
  getMessages,
};
