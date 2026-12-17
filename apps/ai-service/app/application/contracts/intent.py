"""Kết quả phân loại ý định, slots và thông tin cần hỏi thêm của agent."""

from typing import Annotated, Literal

from pydantic import AfterValidator, Field

from app.application.contracts.validation import (
    EntityId,
    Measurement,
    Money,
    StrictContract,
    unique,
)

Intent = Literal[
    "product_search", "product_detail", "size_advice", "return_policy", "greeting", "unsupported"
]


Intents = Annotated[list[Intent], Field(max_length=6), AfterValidator(unique)]


class IntentSlots(StrictContract):
    productId: EntityId | None = None
    maxPrice: Money | None = None
    heightCm: Measurement | None = None
    weightKg: Measurement | None = None
    fitPreference: Literal["regular", "loose", "fitted"] | None = None


class IntentResult(StrictContract):
    intents: Annotated[Intents, Field(min_length=1)]
    slots: IntentSlots
    missingFields: Annotated[
        list[Literal["product", "height", "weight", "budget", "fit"]],
        Field(max_length=5), AfterValidator(unique),
    ]
