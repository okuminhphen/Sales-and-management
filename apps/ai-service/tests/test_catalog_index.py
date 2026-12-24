"""The index follows PostgreSQL whatever order, number or quality of events arrives."""

import json
from collections.abc import AsyncIterator
from decimal import Decimal

import pytest
import pytest_asyncio
from qdrant_client import AsyncQdrantClient

from app.application.catalog_index import CatalogIndexer, InvalidCatalogEvent, parse_catalog_event
from app.domain.models import Product
from app.infrastructure.qdrant_product_store import QdrantProductStore
from app.scripts.consume_catalog_events import CatalogEventHandler
from tests.fakes import OTHER_STORE, STORE, FakeEmbeddings, FakeProductRepository

BIG_ID = 9007199254740993


def product(product_id: int) -> Product:
    return Product(product_id, f"Áo {product_id}", "", Decimal("1"), None, "Áo")


def event(**changes: object) -> bytes:
    envelope: dict[str, object] = {
        "schemaVersion": 1,
        "eventId": "a32345aa-4113-4d3e-a89b-366e62640002",
        "storeId": str(STORE),
        "eventType": "catalog.product.upserted",
        "aggregateType": "product",
        "aggregateId": "1",
        "payload": {"product_id": "1"},
        "occurredAt": "2026-12-24T00:00:00.000Z",
        **changes,
    }
    return json.dumps({key: value for key, value in envelope.items() if value is not None}).encode()


class FakeMessage:
    def __init__(self, body: bytes) -> None:
        self.body = body
        self.outcome: list[str] = []

    async def ack(self) -> None:
        self.outcome.append("ack")

    async def reject(self, requeue: bool = False) -> None:
        self.outcome.append("requeue" if requeue else "drop")


class World:
    def __init__(self) -> None:
        self.repository = FakeProductRepository({STORE: [], OTHER_STORE: []})
        self.embeddings = FakeEmbeddings()
        self.store = QdrantProductStore("http://unused", None, "index", 2)
        self.store._client = AsyncQdrantClient(location=":memory:")
        self.quarantined: list[tuple[bytes, str]] = []
        self.quarantine_available = True
        self.indexer = CatalogIndexer(self.repository, self.embeddings, self.store)
        self.handler = CatalogEventHandler(self.indexer, self.quarantine, retry_delay=0)

    async def quarantine(self, body: bytes, reason: str) -> None:
        if not self.quarantine_available:
            raise ConnectionError("broker unavailable")
        self.quarantined.append((body, reason))

    async def receive(self, body: bytes) -> list[str]:
        message = FakeMessage(body)
        await self.handler(message)
        return message.outcome

    async def indexed(self, store_id: int) -> list[int]:
        return sorted(await self.store.search(store_id, [1.0, 0.0], 100))


@pytest_asyncio.fixture
async def world() -> AsyncIterator[World]:
    result = World()
    await result.store.ensure_collection()
    yield result
    await result.store.close()


@pytest.mark.asyncio
async def test_an_event_puts_the_product_in_the_index_of_its_shop(world: World) -> None:
    world.repository.products[OTHER_STORE] = [product(BIG_ID)]
    body = event(storeId=str(OTHER_STORE), aggregateId=str(BIG_ID))

    for _ in range(2):  # A repeated event changes nothing.
        assert await world.receive(body) == ["ack"]
        assert await world.indexed(OTHER_STORE) == [BIG_ID]
    assert await world.indexed(STORE) == []


@pytest.mark.asyncio
async def test_a_late_delete_event_keeps_a_product_that_is_on_sale(world: World) -> None:
    world.repository.products[STORE] = [product(1)]
    await world.receive(event())
    assert await world.receive(event(eventType="catalog.product.deleted")) == ["ack"]
    assert await world.indexed(STORE) == [1]


@pytest.mark.asyncio
async def test_a_product_that_is_no_longer_on_sale_leaves_the_index(world: World) -> None:
    world.repository.products[STORE] = [product(1)]
    await world.receive(event())
    world.repository.products[STORE] = []
    assert await world.receive(event()) == ["ack"]
    assert await world.indexed(STORE) == []


@pytest.mark.asyncio
async def test_an_event_that_names_the_wrong_shop_changes_nothing(world: World) -> None:
    world.repository.products[OTHER_STORE] = [product(1)]
    await world.receive(event(storeId=str(OTHER_STORE)))

    for event_type in ("catalog.product.upserted", "catalog.product.deleted"):
        await world.receive(event(storeId=str(STORE), eventType=event_type))

    assert await world.indexed(STORE) == []
    assert await world.indexed(OTHER_STORE) == [1]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("body", "reason"),
    [
        (event(storeId=None), "storeId"),
        (event(storeId="0"), "storeId"),
        (event(storeId=1), "storeId"),
        (event(aggregateId="abc"), "aggregateId"),
        (event(aggregateId=str(2**63)), "aggregateId"),
        (event(eventType="catalog.product.exploded"), "eventType"),
        (event(schemaVersion=2), "schemaVersion"),
        (event(schemaVersion=None), "schemaVersion"),
        (b"[]", "not a JSON object"),
        (b"\xff{", "not a JSON object"),
    ],
)
async def test_a_broken_event_is_set_aside_once(world: World, body: bytes, reason: str) -> None:
    assert await world.receive(body) == ["ack"]
    [(kept, why)] = world.quarantined
    assert kept == body
    assert reason in why
    with pytest.raises(InvalidCatalogEvent):
        parse_catalog_event(body)


@pytest.mark.asyncio
async def test_a_temporary_failure_returns_the_event_to_the_queue(world: World) -> None:
    world.repository.products[STORE] = [product(1)]
    world.embeddings.failures = 1

    assert await world.receive(event()) == ["requeue"]
    assert world.quarantined == []
    assert await world.receive(event()) == ["ack"]
    assert await world.indexed(STORE) == [1]


@pytest.mark.asyncio
async def test_a_broken_event_is_not_lost_when_it_cannot_be_set_aside(world: World) -> None:
    world.quarantine_available = False
    assert await world.receive(event(storeId=None)) == ["requeue"]


@pytest.mark.asyncio
async def test_a_full_sync_indexes_every_shop_under_its_own_id(world: World) -> None:
    world.repository.products = {STORE: [product(1), product(2)], OTHER_STORE: [product(3)]}
    assert await world.indexer.sync() == 3
    assert await world.indexed(STORE) == [1, 2]
    assert await world.indexed(OTHER_STORE) == [3]
