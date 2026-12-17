"""DTO HTTP của chatbot: request hiện tại, response hiện tại và contract agent đã chuẩn bị."""

from typing import Literal

from pydantic import BaseModel, Field, model_validator

from app.application.contracts.answer import AnswerPart, AnswerStatus, SizeAdvice
from app.application.contracts.chat_result import ProductPayload, PublicProduct
from app.application.contracts.evidence import KnowledgeSource, Source
from app.application.contracts.validation import (
    EntityId,
    HistoryText,
    MessageText,
    OpaqueId,
    ReplyText,
    ShortText,
    StrictContract,
    unique,
)


class HistoryItem(StrictContract):
    role: Literal["user", "assistant"]
    content: HistoryText


class LegacyChatRequest(StrictContract):
    message: MessageText
    history: list[HistoryItem] = Field(default_factory=list, max_length=6)


class PageContext(StrictContract):
    productId: EntityId


class AgentChatRequest(LegacyChatRequest):
    clientMessageId: OpaqueId
    conversationId: OpaqueId | None = None
    pageContext: PageContext | None = None


class LegacyChatResponse(StrictContract):
    reply: ReplyText
    products: list[ProductPayload] = Field(max_length=50)


class AgentChatResponse(LegacyChatResponse):
    contractVersion: Literal["1.0"]
    runId: OpaqueId
    conversationId: OpaqueId | None = None
    answerStatus: AnswerStatus
    answerParts: list[AnswerPart] = Field(min_length=1, max_length=10)
    sources: list[Source] = Field(max_length=20)
    suggestedQuestions: list[ShortText] = Field(max_length=5)
    knowledgeMode: Literal["demo", "approved", "none"]
    sizeAdvice: SizeAdvice | None = None

    @model_validator(mode="after")
    def coherent_wire_response(self) -> "AgentChatResponse":
        if self.reply != "\n\n".join(part.text for part in self.answerParts):
            raise ValueError("reply must equal the ordered answer parts")
        ids = [source.sourceId for source in self.sources]
        unique(ids)
        referenced = {source_id for part in self.answerParts for source_id in part.sourceIds}
        if referenced != set(ids):
            raise ValueError("Sources must match the references, with no missing/unused source")
        knowledge = [source for source in self.sources if isinstance(source, KnowledgeSource)]
        if any(source.status != self.knowledgeMode for source in knowledge):
            raise ValueError("Knowledge mode contradicts source status")
        if len({source.datasetSnapshotId for source in knowledge}) > 1:
            raise ValueError("A response cannot mix knowledge snapshots")
        return self


# Giữ serializer HTTP hiện tại; các response strict phía trên phục vụ contract AG01.
class ChatResponse(BaseModel):
    reply: str
    products: list[PublicProduct] = Field(default_factory=list)
