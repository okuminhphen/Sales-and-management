"""Ghép schema để chạy shared fixtures; production không import registry này."""

from typing import Any

from pydantic import TypeAdapter

from app.api.chat_dto import (
    AgentChatRequest,
    AgentChatResponse,
    LegacyChatRequest,
    LegacyChatResponse,
)
from app.application.contracts.answer import AnswerDraft, SizeAdvice
from app.application.contracts.chat_result import ProductPayload
from app.application.contracts.evidence import BusinessSource, KnowledgeSource
from app.application.contracts.intent import IntentResult
from app.application.contracts.state import AgentStateContract
from app.application.contracts.tool_inputs import (
    AvailabilityArgs,
    MatchSizeArgs,
    ProductLookupArgs,
    SearchKnowledgeArgs,
    SearchProductsArgs,
)

_CONTRACT_MODELS: dict[str, Any] = {
    "legacy_request": LegacyChatRequest, "agent_request": AgentChatRequest,
    "intent": IntentResult, "draft": AnswerDraft, "knowledge_source": KnowledgeSource,
    "business_source": BusinessSource, "product": ProductPayload,
    "response": LegacyChatResponse | AgentChatResponse, "size_advice": SizeAdvice,
    "state": AgentStateContract, "search_products": SearchProductsArgs,
    "get_product": ProductLookupArgs, "get_product_variants": ProductLookupArgs,
    "get_variant_availability": AvailabilityArgs, "search_knowledge": SearchKnowledgeArgs,
    "get_size_chart": ProductLookupArgs, "match_size": MatchSizeArgs,
}


CONTRACTS: dict[str, TypeAdapter[Any]] = {
    name: TypeAdapter(model) for name, model in _CONTRACT_MODELS.items()
}
