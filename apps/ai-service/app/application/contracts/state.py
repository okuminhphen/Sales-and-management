"""Contract trạng thái chạy và counters; chưa phải implementation LangGraph."""

from typing import Literal

from pydantic import model_validator

from app.application.contracts.intent import Intents, IntentSlots
from app.application.contracts.validation import Counter, OpaqueId, StrictContract

RunStatus = Literal[
    "created", "running", "waiting_for_user", "cancel_requested", "cancelled", "completed",
    "failed", "unknown",
]


FailureCode = Literal[
    "invalid_input", "invalid_tool", "invalid_output", "provider_unavailable",
    "retrieval_unavailable", "tool_unavailable", "budget_exceeded", "deadline_exceeded",
]


class BudgetUsage(StrictContract):
    modelCalls: Counter
    toolCalls: Counter
    graphTransitions: Counter
    inputTokens: Counter
    outputTokens: Counter


class AgentStateContract(StrictContract):
    """Host control metadata; not the LLM output schema or a LangGraph implementation."""

    runId: OpaqueId
    turnId: OpaqueId
    conversationId: OpaqueId | None = None
    stateVersion: Counter
    stateSchemaVersion: Literal["1.0"]
    graphVersion: OpaqueId
    serializerVersion: Literal["json-v1"]
    datasetSnapshotId: OpaqueId | None = None
    status: RunStatus
    intents: Intents
    slots: IntentSlots
    budgetUsage: BudgetUsage
    failureCode: FailureCode | None = None

    @model_validator(mode="after")
    def failure_matches_status(self) -> "AgentStateContract":
        if self.status == "failed" and self.failureCode is None:
            raise ValueError("Failed runs require a failure code")
        if self.status == "completed" and self.failureCode is not None:
            raise ValueError("Completed runs cannot have a failure code")
        return self
