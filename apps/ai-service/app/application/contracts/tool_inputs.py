"""Tham số nghiệp vụ có giới hạn cho tools; không chứa implementation gọi tool."""

from typing import Annotated, Literal

from pydantic import Field

from app.application.contracts.validation import (
    EntityId,
    Measurement,
    Money,
    OpaqueId,
    ProductIds,
    ShortText,
    StrictContract,
)


class ProductLookupArgs(StrictContract):
    productId: EntityId


class SearchProductsArgs(StrictContract):
    query: ShortText | None = None
    categoryId: EntityId | None = None
    sizeId: EntityId | None = None
    maxPrice: Money | None = None
    candidateIds: ProductIds | None = None
    cursor: OpaqueId | None = None
    limit: Annotated[int, Field(ge=1, le=20)] = 5


class AvailabilityArgs(ProductLookupArgs):
    variantIds: Annotated[ProductIds, Field(min_length=1)]


class SearchKnowledgeArgs(StrictContract):
    query: ShortText
    topic: Literal["returns", "sizing"]
    limit: Annotated[int, Field(ge=1, le=5)] = 3


class MatchSizeArgs(StrictContract):
    chartId: OpaqueId
    heightCm: Measurement
    weightKg: Measurement
