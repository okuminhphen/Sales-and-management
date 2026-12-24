import asyncio
import logging
from collections.abc import Awaitable, Callable
from typing import Protocol

import aio_pika

from app.application.catalog_index import CatalogIndexer, InvalidCatalogEvent, parse_catalog_event
from app.core.config import get_settings
from app.infrastructure.gemini_embeddings import GeminiEmbeddingModel
from app.infrastructure.postgres_repository import PostgresProductRepository
from app.infrastructure.qdrant_product_store import QdrantProductStore

logger = logging.getLogger(__name__)

EXCHANGE = "sales.domain-events"
QUEUE = "ai.catalog-indexer"
RETRY_DELAY_SECONDS = 5.0


class IncomingEvent(Protocol):
    """What the handler needs from an aio-pika message."""

    @property
    def body(self) -> bytes: ...

    async def ack(self) -> object: ...

    async def reject(self, requeue: bool = False) -> object: ...


class CatalogEventHandler:
    def __init__(
        self,
        indexer: CatalogIndexer,
        quarantine: Callable[[bytes, str], Awaitable[None]],
        retry_delay: float = RETRY_DELAY_SECONDS,
    ) -> None:
        self._indexer = indexer
        self._quarantine = quarantine
        self._retry_delay = retry_delay

    async def __call__(self, message: IncomingEvent) -> None:
        try:
            try:
                event = parse_catalog_event(message.body)
            except InvalidCatalogEvent as error:
                # Kept elsewhere before the ack below, so the event is never lost.
                await self._quarantine(message.body, str(error))
                logger.error("catalog.event.quarantined", extra={"reason": str(error)})
            else:
                await self._indexer.refresh(int(event.storeId), int(event.aggregateId))
        except Exception as error:
            # A dependency is down. Without the pause the event would spin through the queue.
            logger.error("catalog.event.retry", extra={"error": error})
            await asyncio.sleep(self._retry_delay)
            await message.reject(requeue=True)
        else:
            await message.ack()


async def start_consumer(
    channel: aio_pika.abc.AbstractChannel,
    indexer: CatalogIndexer,
    *,
    queue_name: str = QUEUE,
    retry_delay: float = RETRY_DELAY_SECONDS,
) -> None:
    await channel.set_qos(prefetch_count=10)
    exchange = await channel.declare_exchange(EXCHANGE, aio_pika.ExchangeType.TOPIC, durable=True)
    queue = await channel.declare_queue(queue_name, durable=True)
    aside = await channel.declare_queue(f"{queue_name}.quarantine", durable=True)
    await queue.bind(exchange, "catalog.product.*")

    async def quarantine(body: bytes, reason: str) -> None:
        await channel.default_exchange.publish(
            aio_pika.Message(
                body,
                headers={"x-quarantine-reason": reason},
                delivery_mode=aio_pika.DeliveryMode.PERSISTENT,
            ),
            routing_key=aside.name,
        )

    await queue.consume(CatalogEventHandler(indexer, quarantine, retry_delay))


async def run() -> None:
    settings = get_settings()
    if not settings.qdrant_enabled or not settings.gemini_api_key:
        raise RuntimeError(
            "QDRANT_ENABLED=true and GEMINI_API_KEY are required to consume catalog events"
        )

    repository = PostgresProductRepository(settings.database_url)
    store = QdrantProductStore(
        settings.qdrant_url,
        settings.qdrant_api_key,
        settings.qdrant_collection,
        settings.embedding_dimensions,
    )
    embeddings = GeminiEmbeddingModel(
        settings.gemini_api_key, settings.gemini_embedding_model, settings.embedding_dimensions
    )
    connection = await aio_pika.connect_robust(settings.rabbitmq_url)
    try:
        await store.ensure_collection()
        await start_consumer(
            await connection.channel(), CatalogIndexer(repository, embeddings, store)
        )
        logger.info("catalog.event.consumer_started")
        await asyncio.Future()
    finally:
        await repository.close()
        await store.close()
        await connection.close()


def main() -> None:
    asyncio.run(run())
