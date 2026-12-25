"""Create the HTTP app, wire service dependencies, and manage resource lifetimes."""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.api.request_logging import register_request_logging
from app.api.routes import create_router
from app.api.store_builder_routes import create_store_builder_router
from app.application.chat import ChatService
from app.application.ports import ChatModel, DesignModel, ProductRepository
from app.application.recommendations import RecommendationService
from app.application.store_builder import StoreBuilderService
from app.core.config import Settings, get_settings
from app.core.logging import configure_logging
from app.infrastructure.gemini_chat import GeminiChatModel, UnavailableChatModel
from app.infrastructure.gemini_embeddings import GeminiEmbeddingModel
from app.infrastructure.gemini_store_designer import GeminiStoreDesigner
from app.infrastructure.postgres_repository import PostgresProductRepository
from app.infrastructure.qdrant_product_store import QdrantProductStore


def create_app(
    *,
    settings: Settings | None = None,
    repository: ProductRepository | None = None,
    chat_model: ChatModel | None = None,
    design_model: DesignModel | None = None,
) -> FastAPI:
    resolved_settings = settings or get_settings()
    configure_logging(resolved_settings.log_level)
    logger = logging.getLogger(__name__)
    owns_repository = repository is None
    product_repository = repository or PostgresProductRepository(resolved_settings.database_url)
    model = chat_model or _build_chat_model(resolved_settings)
    embeddings = _build_embedding_model(resolved_settings)
    vector_store = _build_vector_store(resolved_settings)
    recommendations = RecommendationService(product_repository, embeddings, vector_store)
    chat = ChatService(
        recommendations, product_repository, model, resolved_settings.rag_product_limit
    )

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        if vector_store is not None:
            await vector_store.ensure_collection()
        yield
        if owns_repository and isinstance(product_repository, PostgresProductRepository):
            await product_repository.close()
        if vector_store is not None:
            await vector_store.close()

    application = FastAPI(
        title="HappyShop AI Service",
        version="2.0.0",
        lifespan=lifespan,
    )

    register_request_logging(application, logger)
    application.include_router(create_router(recommendations, chat))
    builder = StoreBuilderService(design_model or _build_design_model(resolved_settings))
    application.include_router(
        create_store_builder_router(builder, resolved_settings.ai_internal_token)
    )
    return application


def _build_chat_model(settings: Settings) -> ChatModel:
    if not settings.gemini_api_key:
        return UnavailableChatModel()
    return GeminiChatModel(
        settings.gemini_api_key,
        settings.gemini_model,
        settings.rag_description_char_limit,
        settings.chat_history_turn_limit,
        settings.chat_max_output_tokens,
    )


def _build_design_model(settings: Settings) -> DesignModel | None:
    if not settings.gemini_api_key:
        return None
    return GeminiStoreDesigner(settings.gemini_api_key, settings.store_assistant_model)


def _build_embedding_model(settings: Settings) -> GeminiEmbeddingModel | None:
    if not settings.qdrant_enabled or not settings.gemini_api_key:
        return None
    return GeminiEmbeddingModel(
        settings.gemini_api_key,
        settings.gemini_embedding_model,
        settings.embedding_dimensions,
    )


def _build_vector_store(settings: Settings) -> QdrantProductStore | None:
    if not settings.qdrant_enabled or not settings.gemini_api_key:
        return None
    return QdrantProductStore(
        settings.qdrant_url,
        settings.qdrant_api_key,
        settings.qdrant_collection,
        settings.embedding_dimensions,
    )


app = create_app()
