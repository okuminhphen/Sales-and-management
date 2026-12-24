from qdrant_client import AsyncQdrantClient, models

from app.domain.models import Product


class QdrantProductStore:
    """One collection for every shop. Each point names its shop and each query filters by it."""

    def __init__(self, url: str, api_key: str | None, collection: str, dimensions: int) -> None:
        self._client = AsyncQdrantClient(url=url, api_key=api_key, timeout=10)
        self._collection = collection
        self._dimensions = dimensions

    async def ensure_collection(self) -> None:
        if not await self._client.collection_exists(self._collection):
            await self._client.create_collection(
                collection_name=self._collection,
                vectors_config=models.VectorParams(
                    size=self._dimensions, distance=models.Distance.COSINE
                ),
            )
        # Repeating this is harmless, and collections from before shops still need the index.
        await self._client.create_payload_index(
            collection_name=self._collection,
            field_name="store_id",
            field_schema=models.KeywordIndexParams(
                type=models.KeywordIndexType.KEYWORD, is_tenant=True
            ),
        )

    async def upsert(self, store_id: int, product: Product, vector: list[float]) -> None:
        await self._client.upsert(
            collection_name=self._collection,
            points=[
                models.PointStruct(
                    id=product.id,
                    vector=vector,
                    payload={
                        "store_id": str(store_id),
                        "product_id": product.id,
                        "category": product.category_name,
                    },
                )
            ],
        )

    async def delete(self, store_id: int, product_id: int) -> None:
        await self._client.delete(
            collection_name=self._collection,
            points_selector=models.FilterSelector(
                filter=models.Filter(
                    must=[self._in_shop(store_id), models.HasIdCondition(has_id=[product_id])]
                )
            ),
        )

    async def search(self, store_id: int, vector: list[float], limit: int) -> list[int]:
        results = await self._client.query_points(
            collection_name=self._collection,
            query=vector,
            query_filter=models.Filter(must=[self._in_shop(store_id)]),
            limit=limit,
            with_payload=False,
        )
        return [int(point.id) for point in results.points]

    @staticmethod
    def _in_shop(store_id: int) -> models.FieldCondition:
        return models.FieldCondition(key="store_id", match=models.MatchValue(value=str(store_id)))

    async def close(self) -> None:
        await self._client.close()
