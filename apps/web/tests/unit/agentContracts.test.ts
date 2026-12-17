import { describe, expect, it } from "vitest";
import type { output } from "zod";
import type { agentContractSchemas } from "../../../api/src/modules/chatbot/agent-contracts.dto.js";
import type { AgentChatRequest, AgentChatResponse, AgentIntentResult } from "../../src/types/chatbot";

// Check assignability in the Web strict-null project. The legacy API base config is non-strict.
type Schemas = typeof agentContractSchemas;
const acceptRequest = (value: output<Schemas["agent_request"]>): AgentChatRequest => value;
const acceptResponse = (value: output<Schemas["agent_response"]>): AgentChatResponse => value;
const acceptIntent = (value: output<Schemas["intent"]>): AgentIntentResult => value;

describe("agent frontend contract compatibility", () => {
  it("accepts typed request, response and mixed intent from the API schemas", () => {
    expect(acceptRequest({ message: "Áo", history: [], clientMessageId: "message-1" }).message).toBe("Áo");
    expect(acceptResponse({
      contractVersion: "1.0", runId: "run-1", reply: "Bạn hỏi mẫu nào?", products: [],
      answerStatus: "needs_clarification", answerParts: [{ text: "Bạn hỏi mẫu nào?", sourceIds: [] }],
      sources: [], suggestedQuestions: [], knowledgeMode: "none",
    }).answerStatus).toBe("needs_clarification");
    expect(acceptIntent({
      intents: ["size_advice", "return_policy"], slots: { heightCm: 168 }, missingFields: ["weight"],
    }).intents).toHaveLength(2);
  });
});
