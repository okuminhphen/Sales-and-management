"""Metadata nguồn knowledge/catalog/availability, dùng để đối chiếu citation."""

from typing import Annotated, Literal

from pydantic import AfterValidator, Field, model_validator

from app.application.contracts.validation import (
    CheckedAt,
    EntityId,
    OpaqueId,
    StrictContract,
    unique,
)


class KnowledgeSource(StrictContract):
    kind: Literal["knowledge"]
    sourceId: OpaqueId
    documentId: OpaqueId
    documentVersion: OpaqueId
    sectionId: OpaqueId
    pageNumbers: Annotated[
        list[Annotated[int, Field(ge=1, le=10000)]],
        Field(min_length=1, max_length=20), AfterValidator(unique),
    ]
    datasetSnapshotId: OpaqueId
    topic: Literal["returns", "sizing"]
    status: Literal["demo", "approved"]


class BusinessSource(StrictContract):
    kind: Literal["catalog", "availability"]
    sourceId: OpaqueId
    productId: EntityId
    variantId: EntityId | None = None
    toolVersion: OpaqueId
    checkedAt: CheckedAt

    @model_validator(mode="after")
    def availability_has_variant(self) -> "BusinessSource":
        if self.kind == "availability" and self.variantId is None:
            raise ValueError("Availability evidence requires a variant ID")
        return self


Source = Annotated[KnowledgeSource | BusinessSource, Field(discriminator="kind")]
