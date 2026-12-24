"""Runs on the in-memory Qdrant client, or on a real server when QDRANT_TEST_URL is set."""

import os
from collections.abc import AsyncIterator
from decimal import Decimal
from uuid import uuid4

import pytest
import pytest_asyncio
from qdrant_client import AsyncQdrantClient, models

from app.domain.models import Product
from app.infrastructure.qdrant_product_store import QdrantProductStore
from tests.fakes import OTHER_STORE, STORE

VECTOR = [1.0, 0.0]


def product(product_id: int) -> Product:
    return Product(product_id, "Áo", "", Decimal("1"), None, "Áo")


@pytest_asyncio.fixture
async def store() -> AsyncIterator[QdrantProductStore]:
    url = os.getenv("QDRANT_TEST_URL")
    result = QdrantProductStore(url or "http://unused", None, f"test-{uuid4().hex}", 2)
    if not url:
        result._client = AsyncQdrantClient(location=":memory:")
    await result.ensure_collection()
    yield result
    await result._client.delete_collection(result._collection)
    await result.close()


@pytest.mark.asyncio
async def test_search_returns_only_points_of_the_shop(store: QdrantProductStore) -> None:
    await store.upsert(STORE, product(1), VECTOR)
    await store.upsert(OTHER_STORE, product(2), VECTOR)

    assert await store.search(STORE, VECTOR, 10) == [1]
    assert await store.search(OTHER_STORE, VECTOR, 10) == [2]
    assert await store.search(3, VECTOR, 10) == []


@pytest.mark.asyncio
async def test_a_shop_cannot_delete_the_point_of_another(store: QdrantProductStore) -> None:
    await store.upsert(OTHER_STORE, product(2), VECTOR)

    await store.delete(STORE, 2)
    assert await store.search(OTHER_STORE, VECTOR, 10) == [2]

    await store.delete(OTHER_STORE, 2)
    assert await store.search(OTHER_STORE, VECTOR, 10) == []


@pytest.mark.asyncio
async def test_points_from_before_shops_belong_to_nobody_until_they_are_indexed_again(
    store: QdrantProductStore,
) -> None:
    await store._client.upsert(
        store._collection,
        [models.PointStruct(id=7, vector=VECTOR, payload={"product_id": 7, "category": "Áo"})],
    )
    for store_id in (STORE, OTHER_STORE):
        assert await store.search(store_id, VECTOR, 10) == []

    await store.upsert(STORE, product(7), VECTOR)
    assert await store.search(STORE, VECTOR, 10) == [7]


@pytest.mark.asyncio
async def test_preparing_an_existing_collection_again_keeps_its_points(
    store: QdrantProductStore,
) -> None:
    await store.upsert(STORE, product(1), VECTOR)
    await store.ensure_collection()
    assert await store.search(STORE, VECTOR, 10) == [1]
