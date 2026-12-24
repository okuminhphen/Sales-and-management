"""Runs the consumer on a real RabbitMQ named by RABBITMQ_TEST_URL. Use a disposable broker."""

import asyncio
import json
import os
from decimal import Decimal
from uuid import uuid4

import aio_pika
import pytest
from qdrant_client import AsyncQdrantClient

from app.application.catalog_index import CatalogIndexer
from app.domain.models import Product
from app.infrastructure.qdrant_product_store import QdrantProductStore
from app.scripts.consume_catalog_events import EXCHANGE, start_consumer
from tests.fakes import OTHER_STORE, STORE, FakeEmbeddings, FakeProductRepository


def event(product_id: int, **changes: object) -> bytes:
    return json.dumps(
        {
            "schemaVersion": 1,
            "storeId": str(OTHER_STORE),
            "eventType": "catalog.product.upserted",
            "aggregateId": str(product_id),
            **changes,
        }
    ).encode()


@pytest.mark.asyncio
async def test_a_broken_event_does_not_hold_up_the_queue() -> None:
    url = os.getenv("RABBITMQ_TEST_URL")
    if not url:
        pytest.skip("Set RABBITMQ_TEST_URL to run the consumer on a real RabbitMQ.")
    queue_name = f"test-{uuid4().hex}"
    products = [Product(id_, "Áo", "", Decimal("1"), None, "Áo") for id_ in (1, 2)]
    store = QdrantProductStore("http://unused", None, "infrastructure", 2)
    store._client = AsyncQdrantClient(location=":memory:")
    await store.ensure_collection()
    embeddings = FakeEmbeddings()
    embeddings.failures = 1  # The first good event must survive one failed attempt.
    indexer = CatalogIndexer(FakeProductRepository({OTHER_STORE: products}), embeddings, store)

    async with await aio_pika.connect_robust(url) as connection:
        channel = await connection.channel()
        await start_consumer(channel, indexer, queue_name=queue_name, retry_delay=0.1)
        exchange = await channel.get_exchange(EXCHANGE)
        broken = event(1, storeId=None)
        for body in (broken, event(1), event(2)):
            await exchange.publish(aio_pika.Message(body), "catalog.product.upserted")

        async with asyncio.timeout(15):
            while len(await store.search(OTHER_STORE, [1.0, 0.0], 10)) < 2:
                await asyncio.sleep(0.05)

        aside = await channel.get_queue(f"{queue_name}.quarantine")
        kept = await aside.get(timeout=5)
        assert kept is not None and kept.body == broken
        assert kept.headers["x-quarantine-reason"] == "invalid storeId"
        await kept.ack()
        assert await aside.get(fail=False) is None
        main = await channel.declare_queue(queue_name, passive=True)
        assert main.declaration_result.message_count == 0
        assert await store.search(STORE, [1.0, 0.0], 10) == []
        for name in (queue_name, f"{queue_name}.quarantine"):
            await channel.queue_delete(name)
    await store.close()
