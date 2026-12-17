import { z } from "zod";
import { v2EntityId } from "../../shared/contracts/v2-entity-id.dto.js";

// Count codepoints as Python does, including on older installed Zod versions.
const text = (max: number, trim = true, min = 1) => {
  const schema = trim ? z.string().trim() : z.string();
  return schema.refine((value) => {
    const length = Array.from(value).length;
    return length >= min && length <= max;
  }, `Expected ${min}..${max} codepoints`);
};
const distinct = <T>(values: T[]) => new Set(values).size === values.length;
const opaqueId = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/);
const canonicalMoney = z.string().regex(/^(0|[1-9]\d{0,14})\.\d{4}$/);
const measurement = z.number().finite().positive().max(1000);
const counter = z.number().int().min(0).max(2_147_483_647);
const sourceIds = z.array(opaqueId).max(20).refine(distinct, "Duplicate source IDs");
const productIds = z.array(v2EntityId).max(50).refine(distinct, "Duplicate entity IDs");
const optionalEntityId = v2EntityId.nullable().optional();
const optionalOpaqueId = opaqueId.nullable().optional();
const optionalMeasurement = measurement.nullable().optional();

const chatbotHistoryItem = z.object({
  role: z.enum(["user", "assistant"]), content: text(1000),
}).strict();
export const chatbotMessageBody = z.object({
  message: text(2000), history: z.array(chatbotHistoryItem).max(6).default([]),
}).strict();
export type ChatbotMessageDto = z.infer<typeof chatbotMessageBody>;

// Future agent body: the current HTTP route still accepts only the legacy body.
export const agentChatRequestBody = chatbotMessageBody.extend({
  clientMessageId: opaqueId,
  conversationId: optionalOpaqueId,
  pageContext: z.object({ productId: v2EntityId }).strict().nullable().optional(),
});
export const agentIntent = z.enum([
  "product_search", "product_detail", "size_advice", "return_policy", "greeting", "unsupported",
]);
const intents = z.array(agentIntent).max(6).refine(distinct, "Duplicate intents");
export const agentSlots = z.object({
  productId: optionalEntityId,
  maxPrice: canonicalMoney.nullable().optional(),
  heightCm: optionalMeasurement,
  weightKg: optionalMeasurement,
  fitPreference: z.enum(["regular", "loose", "fitted"]).nullable().optional(),
}).strict();
export const agentIntentResult = z.object({
  intents: intents.refine((values) => values.length > 0, "Expected at least one intent"),
  slots: agentSlots,
  missingFields: z.array(z.enum(["product", "height", "weight", "budget", "fit"]))
    .max(5).refine(distinct, "Duplicate missing fields"),
}).strict();
const answerStatus = z.enum(["answered", "partial", "needs_clarification", "no_evidence", "no_results"]);
const answerPart = z.object({ text: text(10_000), sourceIds }).strict();
const answerParts = z.array(answerPart).min(1).max(10);
const suggestedQuestions = z.array(text(500)).max(5);
export const agentAnswerDraft = z.object({
  answerStatus, answerParts, selectedProductIds: productIds, suggestedQuestions,
}).strict();

const httpImageUrl = text(2048, false).refine((value) => {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && Boolean(url.hostname);
  } catch { return false; }
}, "Expected an HTTP(S) image URL");
export const aiProductPayload = z.object({
  product_id: v2EntityId,
  name: text(255, false),
  description: text(10_000, false, 0),
  price: canonicalMoney,
  images: z.union([z.array(httpImageUrl).max(20), httpImageUrl, z.null()]),
  category_name: text(255, false),
}).strict();
export const knowledgeSource = z.object({
  kind: z.literal("knowledge"), sourceId: opaqueId, documentId: opaqueId,
  documentVersion: opaqueId, sectionId: opaqueId,
  pageNumbers: z.array(z.number().int().min(1).max(10_000)).min(1).max(20)
    .refine(distinct, "Duplicate pages"),
  datasetSnapshotId: opaqueId, topic: z.enum(["returns", "sizing"]),
  status: z.enum(["demo", "approved"]),
}).strict();
export const businessSource = z.object({
  kind: z.enum(["catalog", "availability"]), sourceId: opaqueId, productId: v2EntityId,
  variantId: optionalEntityId, toolVersion: opaqueId,
  checkedAt: z.string().datetime({ precision: 3 }),
}).strict().refine((value) => value.kind !== "availability" || value.variantId != null,
  "Availability evidence requires a variant ID");
const source = z.union([knowledgeSource, businessSource]);

export const sizeAdvice = z.object({
  status: z.enum(["matched", "ambiguous", "no_match", "chart_unavailable"]),
  chartId: optionalOpaqueId, chartVersion: optionalOpaqueId, productId: optionalEntityId,
  heightCm: optionalMeasurement, weightKg: optionalMeasurement,
  candidateSizes: z.array(text(100, false)).max(10).refine(distinct, "Duplicate sizes"),
}).strict().superRefine((value, context) => {
  if (value.status !== "chart_unavailable"
    && [value.chartId, value.chartVersion, value.heightCm, value.weightKg].some((v) => v == null)) {
    context.addIssue({ code: "custom", message: "Missing chart/version or measurements" });
  }
  const count = value.candidateSizes.length;
  if ((value.status === "matched" && count !== 1)
    || (value.status === "ambiguous" && count < 2)
    || (["no_match", "chart_unavailable"].includes(value.status) && count !== 0)) {
    context.addIssue({ code: "custom", message: "Candidate sizes contradict result status" });
  }
});
export const legacyChatResponse = z.object({
  reply: text(10_000), products: z.array(aiProductPayload).max(50),
}).strict();
export const agentChatResponse = legacyChatResponse.extend({
  contractVersion: z.literal("1.0"), runId: opaqueId, conversationId: optionalOpaqueId,
  answerStatus, answerParts, sources: z.array(source).max(20), suggestedQuestions,
  knowledgeMode: z.enum(["demo", "approved", "none"]),
  sizeAdvice: sizeAdvice.nullable().optional(),
}).superRefine((value, context) => {
  const issue = (message: string) => context.addIssue({ code: "custom", message });
  if (value.reply !== value.answerParts.map((part) => part.text).join("\n\n")) {
    issue("reply must equal the ordered answer parts");
  }
  const ids = value.sources.map((entry) => entry.sourceId);
  const referenced = new Set(value.answerParts.flatMap((part) => part.sourceIds));
  if (!distinct(ids) || referenced.size !== ids.length || ids.some((id) => !referenced.has(id))) {
    issue("Sources must match references without missing/unused/duplicate sources");
  }
  const knowledge = value.sources.filter((entry) => entry.kind === "knowledge");
  if (knowledge.some((entry) => entry.status !== value.knowledgeMode)) {
    issue("Knowledge mode contradicts source status");
  }
  if (new Set(knowledge.map((entry) => entry.datasetSnapshotId)).size > 1) {
    issue("A response cannot mix knowledge snapshots");
  }
});
export const aiChatResponse = z.union([legacyChatResponse, agentChatResponse]);
export const agentState = z.object({
  runId: opaqueId, turnId: opaqueId, conversationId: optionalOpaqueId,
  stateVersion: counter, stateSchemaVersion: z.literal("1.0"), graphVersion: opaqueId,
  serializerVersion: z.literal("json-v1"), datasetSnapshotId: optionalOpaqueId,
  status: z.enum([
    "created", "running", "waiting_for_user", "cancel_requested", "cancelled", "completed", "failed", "unknown",
  ]),
  intents, slots: agentSlots,
  budgetUsage: z.object({
    modelCalls: counter, toolCalls: counter, graphTransitions: counter,
    inputTokens: counter, outputTokens: counter,
  }).strict(),
  failureCode: z.enum([
    "invalid_input", "invalid_tool", "invalid_output", "provider_unavailable",
    "retrieval_unavailable", "tool_unavailable", "budget_exceeded", "deadline_exceeded",
  ]).nullable().optional(),
}).strict().superRefine((value, context) => {
  if ((value.status === "failed" && value.failureCode == null)
    || (value.status === "completed" && value.failureCode != null)) {
    context.addIssue({ code: "custom", message: "Failure code contradicts run status" });
  }
});

const productLookup = z.object({ productId: v2EntityId }).strict();
export const searchProductsArgs = z.object({
  query: text(500).nullable().optional(), categoryId: optionalEntityId, sizeId: optionalEntityId,
  maxPrice: canonicalMoney.nullable().optional(),
  candidateIds: productIds.nullable().optional(), cursor: optionalOpaqueId,
  limit: z.number().int().min(1).max(20).default(5),
}).strict();
const availabilityArgs = productLookup.extend({
  variantIds: productIds.refine((values) => values.length > 0, "Expected variant IDs"),
});
const searchKnowledgeArgs = z.object({
  query: text(500), topic: z.enum(["returns", "sizing"]),
  limit: z.number().int().min(1).max(5).default(3),
}).strict();
const matchSizeArgs = z.object({ chartId: opaqueId, heightCm: measurement, weightKg: measurement }).strict();
export const agentContractSchemas = {
  legacy_request: chatbotMessageBody, agent_request: agentChatRequestBody,
  intent: agentIntentResult, draft: agentAnswerDraft,
  knowledge_source: knowledgeSource, business_source: businessSource, product: aiProductPayload,
  response: aiChatResponse, agent_response: agentChatResponse, size_advice: sizeAdvice,
  state: agentState, search_products: searchProductsArgs, get_product: productLookup,
  get_product_variants: productLookup, get_variant_availability: availabilityArgs,
  search_knowledge: searchKnowledgeArgs, get_size_chart: productLookup, match_size: matchSizeArgs,
};
export const aiRecommendationResponse = z.array(aiProductPayload).max(50);
export const aiPersonalizedRecommendationResponse = z.object({
  user_id: v2EntityId, recommendations: aiRecommendationResponse,
}).strict();
export type ChatbotResponseDto = z.infer<typeof aiChatResponse>;
