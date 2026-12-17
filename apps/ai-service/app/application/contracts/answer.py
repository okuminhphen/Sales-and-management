"""Bản nháp model, từng phần trả lời và kết quả tư vấn size có cấu trúc."""

from typing import Annotated, Literal

from pydantic import AfterValidator, Field, StringConstraints, model_validator

from app.application.contracts.validation import (
    EntityId,
    Measurement,
    OpaqueId,
    ProductIds,
    ReplyText,
    ShortText,
    SourceIds,
    StrictContract,
    unique,
)

AnswerStatus = Literal["answered", "partial", "needs_clarification", "no_evidence", "no_results"]


class AnswerPart(StrictContract):
    text: ReplyText
    sourceIds: SourceIds


class AnswerDraft(StrictContract):
    """Model may propose claims/IDs, never source metadata, owner, or budget."""

    answerStatus: AnswerStatus
    answerParts: list[AnswerPart] = Field(min_length=1, max_length=10)
    selectedProductIds: ProductIds
    suggestedQuestions: list[ShortText] = Field(max_length=5)


class SizeAdvice(StrictContract):
    status: Literal["matched", "ambiguous", "no_match", "chart_unavailable"]
    chartId: OpaqueId | None = None
    chartVersion: OpaqueId | None = None
    productId: EntityId | None = None
    heightCm: Measurement | None = None
    weightKg: Measurement | None = None
    candidateSizes: Annotated[
        list[Annotated[str, StringConstraints(min_length=1, max_length=100)]],
        Field(max_length=10), AfterValidator(unique),
    ]

    @model_validator(mode="after")
    def chart_matches_result_shape(self) -> "SizeAdvice":
        count = len(self.candidateSizes)
        required = (self.chartId, self.chartVersion, self.heightCm, self.weightKg)
        if self.status != "chart_unavailable" and any(value is None for value in required):
            raise ValueError("A size match requires chart/version and both measurements")
        if (self.status == "matched" and count != 1) or (
            self.status == "ambiguous" and count < 2
        ) or (self.status in {"no_match", "chart_unavailable"} and count != 0):
            raise ValueError("Candidate sizes contradict the result status")
        return self
