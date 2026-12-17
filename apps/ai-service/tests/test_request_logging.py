"""HTTP behavior that must survive moving request middleware out of main.py."""

import logging
from uuid import UUID

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app
from tests.fakes import FakeChatModel, FakeProductRepository


@pytest.fixture
def application(monkeypatch: pytest.MonkeyPatch) -> FastAPI:
    # Keep pytest's log capture handler while exercising the real app wiring.
    monkeypatch.setattr("app.main.configure_logging", lambda _level: None)
    return create_app(
        settings=Settings(qdrant_enabled=False),
        repository=FakeProductRepository([]),
        chat_model=FakeChatModel(),
    )


def test_request_id_and_completion_log_are_preserved(
    application: FastAPI, caplog: pytest.LogCaptureFixture,
) -> None:
    caplog.set_level(logging.INFO, logger="app.main")
    with TestClient(application) as client:
        response = client.get("/health/live", headers={"X-Request-ID": "request-logging-1"})

    assert response.status_code == 200
    assert response.headers["x-request-id"] == "request-logging-1"
    completed = next(record for record in caplog.records if record.msg == "http.request.completed")
    assert completed.name == "app.main"
    assert completed.__dict__["request_id"] == "request-logging-1"
    assert completed.__dict__["method"] == "GET"
    assert completed.__dict__["path"] == "/health/live"
    assert completed.__dict__["status_code"] == 200
    assert completed.__dict__["duration_ms"] >= 0


def test_missing_request_id_gets_a_generated_uuid(application: FastAPI) -> None:
    with TestClient(application) as client:
        response = client.get("/health/live")

    assert response.status_code == 200
    assert UUID(response.headers["x-request-id"]).version == 4


def test_uncaught_error_keeps_safe_body_and_correlated_logs(
    application: FastAPI, caplog: pytest.LogCaptureFixture,
) -> None:
    @application.get("/test-error")
    async def failing_route() -> None:
        raise LookupError("upstream fixture detail")

    caplog.set_level(logging.INFO, logger="app.main")
    with TestClient(application) as client:
        response = client.get("/test-error", headers={"X-Request-ID": "request-error-1"})

    assert response.status_code == 500
    assert response.headers["x-request-id"] == "request-error-1"
    assert response.json() == {
        "error": {
            "code": "INTERNAL_ERROR",
            "message": "Internal server error",
            "requestId": "request-error-1",
        }
    }
    failed = next(record for record in caplog.records if record.msg == "http.request.failed")
    completed = next(record for record in caplog.records if record.msg == "http.request.completed")
    assert failed.name == completed.name == "app.main"
    assert failed.__dict__["request_id"] == completed.__dict__["request_id"] == "request-error-1"
    assert failed.__dict__["path"] == "/test-error"
    assert isinstance(failed.__dict__["error"], LookupError)
    assert completed.__dict__["status_code"] == 500
