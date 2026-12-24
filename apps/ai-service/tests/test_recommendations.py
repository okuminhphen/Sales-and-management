from decimal import Decimal

import pytest

from app.application.chunking import chunk_text
from app.application.recommendations import RecommendationService
from app.domain.models import Product, UserSignal
from tests.fakes import STORE, FakeEmbeddings, FakeProductRepository


def product(product_id: int, name: str, category: str) -> Product:
    return Product(product_id, name, "cotton mềm", Decimal("100000"), [], category)


@pytest.mark.asyncio
async def test_similar_products_prioritizes_content() -> None:
    products = [
        product(1, "Pijama xanh", "Pijama"),
        product(2, "Pijama hồng", "Pijama"),
        product(3, "Váy công sở", "Váy"),
    ]
    service = RecommendationService(FakeProductRepository({STORE: products}))

    result = await service.similar_products(STORE, 1, 2)

    assert [item.id for item in result] == [2, 3]


@pytest.mark.asyncio
async def test_personalized_products_excludes_seen_product() -> None:
    products = [
        product(1, "Pijama xanh", "Pijama"),
        product(2, "Pijama hồng", "Pijama"),
        product(3, "Váy công sở", "Váy"),
    ]
    repository = FakeProductRepository(
        {STORE: products}, {STORE: [UserSignal(product_id=1, score=10)]}
    )
    service = RecommendationService(repository)

    result = await service.products_for_user(STORE, 99, 2)

    assert [item.id for item in result] == [2, 3]


class FakeVectorStore:
    async def ensure_collection(self) -> None:
        return None

    async def upsert(self, store_id: int, product: Product, vector: list[float]) -> None:
        del store_id, product, vector

    async def delete(self, store_id: int, product_id: int) -> None:
        del store_id, product_id

    async def search(self, store_id: int, vector: list[float], limit: int) -> list[int]:
        del store_id, vector, limit
        return [3, 2]


@pytest.mark.asyncio
async def test_query_prefers_semantic_vector_result_then_tfidf_fallback() -> None:
    products = [
        product(1, "Pijama xanh", "Pijama"),
        product(2, "Pijama hồng", "Pijama"),
        product(3, "Váy công sở", "Váy"),
    ]
    service = RecommendationService(
        FakeProductRepository({STORE: products}),
        embeddings=FakeEmbeddings(),
        vector_store=FakeVectorStore(),
    )

    result = await service.products_for_query(STORE, "Tìm sản phẩm phù hợp", 3)

    assert [item.id for item in result] == [3, 2, 1]


def test_chunking_is_reserved_for_long_knowledge_documents() -> None:
    chunks = chunk_text("Một. Hai. Ba.", max_characters=7, overlap_characters=0)

    assert chunks == ["Một.", "Hai.", "Ba."]
