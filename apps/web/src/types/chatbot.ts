export type ChatbotProductPayload = {
  id?: string;
  product_id?: string;
  name?: string;
  description?: string;
  price?: number | string;
  image?: unknown;
  images?: unknown;
};

export type LegacyChatbotResponse = {
  reply: string;
  products: ChatbotProductPayload[];
};

export type AgentIntent = "product_search" | "product_detail" | "size_advice"
  | "return_policy" | "greeting" | "unsupported";
export type AgentAnswerStatus = "answered" | "partial" | "needs_clarification" | "no_evidence" | "no_results";
export type AgentChatRequest = {
  message: string;
  history?: { role: "user" | "assistant"; content: string }[];
  clientMessageId: string;
  conversationId?: string | null;
  pageContext?: { productId: string } | null;
};
export type AgentSlots = {
  productId?: string | null;
  maxPrice?: string | null;
  heightCm?: number | null;
  weightKg?: number | null;
  fitPreference?: "regular" | "loose" | "fitted" | null;
};
export type AgentIntentResult = {
  intents: AgentIntent[];
  slots: AgentSlots;
  missingFields: ("product" | "height" | "weight" | "budget" | "fit")[];
};
export type AgentKnowledgeSource = {
  kind: "knowledge";
  sourceId: string;
  documentId: string;
  documentVersion: string;
  sectionId: string;
  pageNumbers: number[];
  datasetSnapshotId: string;
  topic: "returns" | "sizing";
  status: "demo" | "approved";
};
export type AgentBusinessSource = {
  kind: "catalog" | "availability";
  sourceId: string;
  productId: string;
  variantId?: string | null;
  toolVersion: string;
  checkedAt: string;
};
export type AgentSizeAdvice = {
  status: "matched" | "ambiguous" | "no_match" | "chart_unavailable";
  chartId?: string | null;
  chartVersion?: string | null;
  productId?: string | null;
  heightCm?: number | null;
  weightKg?: number | null;
  candidateSizes: string[];
};
export type AgentProduct = {
  product_id: string;
  name: string;
  description: string;
  price: string;
  images: string[] | string | null;
  category_name: string;
};
export type AgentChatResponse = {
  contractVersion: "1.0";
  runId: string;
  conversationId?: string | null;
  reply: string;
  products: AgentProduct[];
  answerStatus: AgentAnswerStatus;
  answerParts: { text: string; sourceIds: string[] }[];
  sources: (AgentKnowledgeSource | AgentBusinessSource)[];
  suggestedQuestions: string[];
  knowledgeMode: "demo" | "approved" | "none";
  sizeAdvice?: AgentSizeAdvice | null;
};
export type ChatbotResponse = LegacyChatbotResponse | AgentChatResponse;
