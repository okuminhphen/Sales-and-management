import asyncio
import logging

from anyio.to_thread import run_sync
from sklearn.feature_extraction.text import TfidfVectorizer  # type: ignore[import-untyped]
from sklearn.metrics.pairwise import cosine_similarity  # type: ignore[import-untyped]

from app.application.ports import EmbeddingModel, ProductRepository, ProductVectorStore
from app.application.product_mapper import to_search_document
from app.application.provider_failure import provider_failure
from app.domain.models import Product

# Leave one second of the API’s default ten for transport and serialization.
REQUEST_SECONDS = 9.0
SEMANTIC_SECONDS = 2.5
logger = logging.getLogger(__name__)


class RecommendationService:
    def __init__(
        self,
        repository: ProductRepository,
        embeddings: EmbeddingModel | None = None,
        vector_store: ProductVectorStore | None = None,
    ) -> None:
        self._repository = repository
        self._embeddings = embeddings
        self._vector_store = vector_store

    async def similar_products(
        self, store_id: int, product_id: int, limit: int = 10
    ) -> list[Product]:
        products = await self._repository.list_products(store_id)
        product_by_id = {product.id: product for product in products}
        selected = product_by_id.get(product_id)
        if selected is None:
            raise LookupError(f"Product {product_id} was not found")
        semantic_ids = await self._semantic_ids(
            store_id, to_search_document(selected), limit + 1, document=True
        )
        semantic = [
            product_by_id[item_id]
            for item_id in semantic_ids
            if item_id != product_id and item_id in product_by_id
        ]
        fallback = await run_sync(self._rank_similar, products, product_id, limit)
        return self._merge(semantic, fallback, limit)

    async def products_for_user(
        self, store_id: int, account_id: int, limit: int = 10
    ) -> list[Product]:
        products = await self._repository.list_products(store_id)
        signals = await self._repository.get_user_signals(store_id, account_id)
        weights = {signal.product_id: signal.score for signal in signals}
        return await run_sync(self._rank_for_user, products, weights, limit)

    async def products_for_query(
        self, store_id: int, query: str, limit: int = 20
    ) -> list[Product]:
        products = await self._repository.list_products(store_id)
        product_by_id = {product.id: product for product in products}
        semantic_ids = await self._semantic_ids(store_id, query, limit)
        semantic = [product_by_id[item_id] for item_id in semantic_ids if item_id in product_by_id]
        fallback = await run_sync(self._rank_query, products, query, limit)
        return self._merge(semantic, fallback, limit)

    async def _semantic_ids(
        self, store_id: int, text: str, limit: int, document: bool = False
    ) -> list[int]:
        if self._embeddings is None or self._vector_store is None:
            return []
        try:
            async with asyncio.timeout(SEMANTIC_SECONDS):
                vector = await (
                    self._embeddings.embed_document(text)
                    if document
                    else self._embeddings.embed_query(text)
                )
                return await self._vector_store.search(store_id, vector, limit)
        except TimeoutError:
            logger.warning("recommendations.semantic.timeout")
            return []
        except Exception as error:
            logger.warning("recommendations.semantic.unavailable", extra=provider_failure(error))
            return []

    @staticmethod
    def _merge(primary: list[Product], fallback: list[Product], limit: int) -> list[Product]:
        seen: set[int] = set()
        result: list[Product] = []
        for product in [*primary, *fallback]:
            if product.id not in seen:
                seen.add(product.id)
                result.append(product)
            if len(result) == limit:
                break
        return result

    @staticmethod
    def _documents(products: list[Product]) -> list[str]:
        return [to_search_document(product) or "unknown" for product in products]

    @classmethod
    def _rank_similar(cls, products: list[Product], product_id: int, limit: int) -> list[Product]:
        if not products:
            return []
        try:
            selected_index = next(i for i, item in enumerate(products) if item.id == product_id)
        except StopIteration as error:
            raise LookupError(f"Product {product_id} was not found") from error

        matrix = TfidfVectorizer().fit_transform(cls._documents(products))
        scores = cosine_similarity(matrix[selected_index], matrix).ravel()
        ranked = sorted(
            (index for index in range(len(products)) if index != selected_index),
            key=lambda index: (-scores[index], products[index].id),
        )
        return [products[index] for index in ranked[:limit]]

    @classmethod
    def _rank_for_user(
        cls, products: list[Product], weights: dict[int, float], limit: int
    ) -> list[Product]:
        if not products:
            return []
        if not weights:
            return sorted(products, key=lambda product: product.id)[:limit]

        matrix = TfidfVectorizer().fit_transform(cls._documents(products))
        product_index = {product.id: index for index, product in enumerate(products)}
        excluded = set(weights)
        totals = [0.0] * len(products)

        for product_id, weight in weights.items():
            source_index = product_index.get(product_id)
            if source_index is None:
                continue
            similarities = cosine_similarity(matrix[source_index], matrix).ravel()
            for index, similarity in enumerate(similarities):
                if products[index].id not in excluded:
                    totals[index] += float(similarity) * weight

        candidates = [index for index, product in enumerate(products) if product.id not in excluded]
        candidates.sort(key=lambda index: (-totals[index], products[index].id))
        return [products[index] for index in candidates[:limit]]

    @classmethod
    def _rank_query(cls, products: list[Product], query: str, limit: int) -> list[Product]:
        if not products:
            return []
        documents = cls._documents(products)
        matrix = TfidfVectorizer().fit_transform([*documents, query])
        scores = cosine_similarity(matrix[-1], matrix[:-1]).ravel()
        ranked = sorted(
            range(len(products)),
            key=lambda index: (-scores[index], products[index].id),
        )
        return [products[index] for index in ranked[:limit]]
