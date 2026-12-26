import asyncio
import json
import logging
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from google.genai.errors import ClientError

from app.api.routes import create_router
from app.application import chat, recommendations
from app.application.chat import ChatService
from app.application.recommendations import RecommendationService
from app.core.config import Settings
from app.core.logging import JsonFormatter
from app.domain.models import Product
from app.infrastructure import gemini_embeddings
from app.infrastructure.gemini_chat import GeminiChatModel
from app.infrastructure.gemini_embeddings import GeminiEmbeddingModel
from tests.fakes import STORE, FakeChatModel, FakeEmbeddings, FakeProductRepository
from tests.test_recommendations import FakeVectorStore


@pytest.fixture
def restore_logging(monkeypatch: pytest.MonkeyPatch) -> None:
    # create_app configures a stdout handler that must not outlive capsys.
    root = logging.getLogger()
    monkeypatch.setattr(root, "handlers", list(root.handlers))
    monkeypatch.setattr(root, "level", root.level)


@pytest.fixture
def catalog(monkeypatch: pytest.MonkeyPatch) -> FakeProductRepository:
    monkeypatch.setattr(recommendations, "SEMANTIC_SECONDS", 0.03)
    monkeypatch.setattr(chat, "REQUEST_SECONDS", 0.3)
    return FakeProductRepository({STORE: [
        Product(1, "Áo lanh", "Cổ tròn", Decimal("100"), None, "Áo"),
        Product(2, "Áo lanh xanh", "Cổ tròn", Decimal("120"), None, "Áo"),
        Product(3, "Giày", "Da", Decimal("150"), None, "Giày"),
    ]})


class Stalled:
    def __init__(self) -> None:
        self.started = asyncio.Event()
        self.cancelled = asyncio.Event()

    async def wait(self, *args: object, **kwargs: object) -> None:
        self.started.set()
        try:
            await asyncio.Future[None]()
        except asyncio.CancelledError:
            self.cancelled.set()
            raise


@pytest.mark.parametrize("failure", ["timeout", "error", "vector_store"])
async def test_semantic_failure_returns_tfidf_in_time(
    catalog: FakeProductRepository, caplog: pytest.LogCaptureFixture, failure: str
) -> None:
    blocked = Stalled()
    embeddings, vectors = FakeEmbeddings(), FakeVectorStore()
    if failure == "vector_store":
        vectors.search = AsyncMock(side_effect=blocked.wait)
    elif failure == "error":
        embeddings.embed_document = AsyncMock(side_effect=RuntimeError("private-key"))
    else:
        embeddings.embed_document = AsyncMock(side_effect=blocked.wait)
    service = RecommendationService(catalog, embeddings, vectors)
    result = await asyncio.wait_for(service.similar_products(STORE, 1, 1), 1)
    assert [p.id for p in result] == [2]
    if failure != "error":
        assert blocked.cancelled.is_set()
        assert caplog.messages.count("recommendations.semantic.timeout") == 1
    assert "private-key" not in caplog.text and "Áo lanh" not in caplog.text


async def test_chat_uses_tfidf_when_embedding_stalls(
    catalog: FakeProductRepository, caplog: pytest.LogCaptureFixture
) -> None:
    blocked = Stalled()
    embeddings = FakeEmbeddings()
    embeddings.embed_query = AsyncMock(side_effect=blocked.wait)
    model = FakeChatModel()
    service = ChatService(
        RecommendationService(catalog, embeddings, FakeVectorStore()), catalog, model
    )
    result = await asyncio.wait_for(service.reply(STORE, "Giày riêng tư"), 1)
    assert blocked.cancelled.is_set()
    assert result["products"][0]["product_id"] == "3"
    assert "Giày riêng tư" not in caplog.text


async def test_chat_deadline_cancels_stalled_model(catalog: FakeProductRepository) -> None:
    blocked = Stalled()
    model = FakeChatModel()
    model.reply = AsyncMock(side_effect=blocked.wait)
    service = ChatService(RecommendationService(catalog), catalog, model)
    task = asyncio.create_task(service.reply(STORE, "Áo"))
    try:
        done, _ = await asyncio.wait({task}, timeout=1)
        assert task in done, "chat did not enforce its own deadline"
        with pytest.raises(TimeoutError):
            await task
        assert blocked.cancelled.is_set()
    finally:
        if not task.done():
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)


@pytest.mark.parametrize("stage", ["query", "document", "model"])
async def test_request_cancellation_reaches_async_gemini(
    catalog: FakeProductRepository, monkeypatch: pytest.MonkeyPatch, stage: str
) -> None:
    blocked = Stalled()
    models = SimpleNamespace(embed_content=blocked.wait, generate_content=blocked.wait)
    client = SimpleNamespace(aio=SimpleNamespace(models=models))
    monkeypatch.setattr(gemini_embeddings.genai, "Client", lambda **_: client)
    embeddings = GeminiEmbeddingModel("unused", "test", 2)
    service = RecommendationService(catalog, embeddings, FakeVectorStore())
    if stage == "document":
        task = asyncio.create_task(service.similar_products(STORE, 1))
    elif stage == "query":
        task = asyncio.create_task(service.products_for_query(STORE, "Áo"))
    else:
        model = GeminiChatModel("unused", "test")
        assistant = ChatService(RecommendationService(catalog), catalog, model)
        task = asyncio.create_task(assistant.reply(STORE, "Áo"))
    try:
        await asyncio.wait_for(blocked.started.wait(), 0.5)
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task
        assert blocked.cancelled.is_set()
    finally:
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)


async def test_document_and_query_keep_embedding_config(monkeypatch: pytest.MonkeyPatch) -> None:
    embed = AsyncMock(return_value=SimpleNamespace(embeddings=[SimpleNamespace(values=[1, 2])]))
    client = SimpleNamespace(aio=SimpleNamespace(models=SimpleNamespace(embed_content=embed)))
    monkeypatch.setattr(gemini_embeddings.genai, "Client", lambda **_: client)
    model = GeminiEmbeddingModel("unused", "test", 2)
    assert await model.embed_document("hàng") == [1, 2]
    assert await model.embed_query("tìm") == [1, 2]
    configs = [call.kwargs["config"] for call in embed.await_args_list]
    assert [config.task_type for config in configs] == ["RETRIEVAL_DOCUMENT", "RETRIEVAL_QUERY"]
    assert all(config.output_dimensionality == 2 for config in configs)


async def test_client_disconnect_stops_the_provider(catalog: FakeProductRepository) -> None:
    blocked = Stalled()
    model = FakeChatModel()
    model.reply = AsyncMock(side_effect=blocked.wait)
    ranking = RecommendationService(catalog)
    app = FastAPI()
    app.include_router(create_router(ranking, ChatService(ranking, catalog, model)))
    messages = asyncio.Queue[dict[str, object]]()
    messages.put_nowait({"type": "http.request", "body": b'{"message":"hello"}'})

    scope = {
        "type": "http", "method": "POST", "path": "/chat", "query_string": b"storeId=1",
        "headers": [(b"content-type", b"application/json")],
    }
    task = asyncio.create_task(app(scope, messages.get, AsyncMock()))
    try:
        await asyncio.wait_for(blocked.started.wait(), 1)
        messages.put_nowait({"type": "http.disconnect"})
        with pytest.raises(asyncio.CancelledError):
            await task
        assert blocked.cancelled.is_set()
    finally:
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)


@pytest.mark.usefixtures("restore_logging")
def test_failed_chat_keeps_http_error_and_does_not_log_provider_text(
    catalog: FakeProductRepository, capsys: pytest.CaptureFixture[str]
) -> None:
    from app.main import create_app

    model = FakeChatModel()
    error = ClientError(404, {"error": {
        "status": "NOT_FOUND", "message": "private-key: private-question",
    }})
    model.reply = AsyncMock(side_effect=error)
    app = create_app(settings=Settings(GEMINI_API_KEY=None), repository=catalog, chat_model=model)
    with TestClient(app) as client:
        result = client.post("/chat?storeId=1", json={"message": "private-question"})
    assert result.status_code == 500
    assert result.json()["error"]["code"] == "INTERNAL_ERROR"
    logs = capsys.readouterr().out
    output = logs + result.text
    assert "private-key" not in output
    assert "private-question" not in output
    records = [json.loads(line) for line in logs.splitlines()]
    [warning] = [r for r in records if r["message"] == "chat.model.unavailable"]
    assert warning["level"] == "warning"
    assert warning["error_type"] == "ClientError"
    assert warning["provider_http_code"] == 404
    assert warning["provider_status"] == "NOT_FOUND"
    assert any(r["level"] == "error" and r["message"] == "http.request.failed" for r in records)
    assert any(r.get("status_code") == 500 for r in records)


@pytest.mark.parametrize("status", ["RESOURCE_EXHAUSTED", "private-key"])
async def test_semantic_warning_only_logs_provider_metadata(
    catalog: FakeProductRepository, caplog: pytest.LogCaptureFixture, status: str
) -> None:
    embeddings = FakeEmbeddings()
    error = ClientError(429, {"error": {"status": status, "message": "private-question"}})
    embeddings.embed_query = AsyncMock(side_effect=error)
    service = RecommendationService(catalog, embeddings, FakeVectorStore())
    assert await service.products_for_query(STORE, "Giày private-question")
    [warning] = [
        r for r in caplog.records if r.getMessage() == "recommendations.semantic.unavailable"
    ]
    line = JsonFormatter().format(warning)
    assert "private" not in line
    record = json.loads(line)
    assert record["error_type"] == "ClientError"
    assert record["provider_http_code"] == 429
    assert record.get("provider_status") == (status if status == "RESOURCE_EXHAUSTED" else None)


@pytest.mark.usefixtures("restore_logging")
async def test_full_app_disconnect_is_info_not_server_error(
    catalog: FakeProductRepository, capsys: pytest.CaptureFixture[str]
) -> None:
    from app.main import create_app

    blocked = Stalled()
    model = FakeChatModel()
    model.reply = AsyncMock(side_effect=blocked.wait)
    app = create_app(settings=Settings(GEMINI_API_KEY=None), repository=catalog, chat_model=model)
    messages = asyncio.Queue[dict[str, object]]()
    messages.put_nowait({"type": "http.request", "body": b'{"message":"hello"}'})
    scope = {
        "type": "http", "method": "POST", "path": "/chat", "query_string": b"storeId=1",
        "headers": [(b"content-type", b"application/json")],
    }
    task = asyncio.create_task(app(scope, messages.get, AsyncMock()))
    try:
        await asyncio.wait_for(blocked.started.wait(), 1)
        messages.put_nowait({"type": "http.disconnect"})
        await asyncio.wait_for(task, 1)
        assert blocked.cancelled.is_set()
    finally:
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)
    output = capsys.readouterr().out
    assert "http.request.failed" not in output and "Traceback" not in output
    records = [json.loads(line) for line in output.splitlines()]
    [done] = [r for r in records if r["message"] == "http.request.completed"]
    assert done["level"] == "info"
    assert done["status_code"] == 499
