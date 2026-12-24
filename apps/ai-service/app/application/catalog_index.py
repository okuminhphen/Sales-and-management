"""Giữ chỉ mục tìm kiếm khớp với sản phẩm đang bán của từng shop."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, ValidationError

from app.application.contracts.validation import EntityId
from app.application.ports import CatalogSource, EmbeddingModel, ProductVectorStore
from app.application.product_mapper import to_search_document
from app.domain.models import Product


class InvalidCatalogEvent(ValueError):
    """The event can never be processed, so trying again is pointless."""


class CatalogEvent(BaseModel):
    """The part of the envelope the indexer relies on. Newer publishers may add fields."""

    model_config = ConfigDict(extra="ignore", strict=True)

    schemaVersion: Literal[1]
    storeId: EntityId
    eventType: Literal["catalog.product.upserted", "catalog.product.deleted"]
    aggregateId: EntityId


def parse_catalog_event(body: bytes) -> CatalogEvent:
    try:
        return CatalogEvent.model_validate_json(body)
    except ValidationError as error:
        fields = sorted({str(item["loc"][0]) for item in error.errors() if item["loc"]})
        reason = f"invalid {', '.join(fields)}" if fields else "not a JSON object"
        raise InvalidCatalogEvent(reason) from error


class CatalogIndexer:
    def __init__(
        self, catalog: CatalogSource, embeddings: EmbeddingModel, store: ProductVectorStore
    ) -> None:
        self._catalog = catalog
        self._embeddings = embeddings
        self._store = store

    async def refresh(self, store_id: int, product_id: int) -> None:
        """Copy the current state. Events may repeat or come late, so their type is not trusted."""
        product = await self._catalog.find_product_by_id(store_id, product_id)
        if product is None:
            await self._store.delete(store_id, product_id)
        else:
            await self._index(store_id, product)

    async def sync(self) -> int:
        count = 0
        for store_id in await self._catalog.list_store_ids():
            for product in await self._catalog.list_products(store_id):
                await self._index(store_id, product)
                count += 1
        return count

    async def _index(self, store_id: int, product: Product) -> None:
        vector = await self._embeddings.embed_document(to_search_document(product))
        await self._store.upsert(store_id, product, vector)
