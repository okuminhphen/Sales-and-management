import json
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import pytest
from google.genai import errors

from app.application.contracts.store_builder import IntakeRequest
from app.application.store_builder import DesignFailed, StoreBuilderService
from app.core.config import Settings
from app.infrastructure import gemini_store_designer


def test_default_models(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("GEMINI_MODEL", raising=False)
    monkeypatch.delenv("STORE_ASSISTANT_MODEL", raising=False)
    settings = Settings(_env_file=None)
    assert settings.gemini_model == settings.store_assistant_model == "gemini-3.5-flash-lite"


async def test_designer_uses_supported_generation_config(monkeypatch: pytest.MonkeyPatch) -> None:
    usage = SimpleNamespace(
        prompt_token_count=20, candidates_token_count=8, thoughts_token_count=None
    )
    generate = AsyncMock(return_value=SimpleNamespace(text="{}", usage_metadata=usage))
    client = SimpleNamespace(aio=SimpleNamespace(models=SimpleNamespace(generate_content=generate)))
    monkeypatch.setattr(gemini_store_designer.genai, "Client", lambda **_: client)
    designer = gemini_store_designer.GeminiStoreDesigner("unused", "gemini-3.5-flash-lite")
    reply = await designer.generate("instructions", "data", 1234)
    kwargs = generate.await_args.kwargs
    assert kwargs["model"] == "gemini-3.5-flash-lite"
    assert kwargs["config"].thinking_config is None
    assert kwargs["config"].max_output_tokens == 1234
    assert kwargs["config"].response_mime_type == "application/json"
    assert reply.output_tokens == 8


@pytest.mark.parametrize(
    ("steps", "expected", "calls"),
    [
        ([503, "bad", "ok"], "OK", 3),
        (["bad", 503, "ok"], "OK", 3),
        ([503, 503, "ok"], "ASSISTANT_UNAVAILABLE", 2),
        ([503, "bad", "bad"], "INVALID_PROPOSAL", 3),
        ([429, "ok"], "ASSISTANT_UNAVAILABLE", 1),
        ([400, "ok"], "ASSISTANT_UNAVAILABLE", 1),
        ([500, "ok"], "ASSISTANT_UNAVAILABLE", 1),
        ([504, "ok"], "ASSISTANT_UNAVAILABLE", 1),
        (["timeout", "ok"], "ASSISTANT_UNAVAILABLE", 1),
        ([503, "ok"], "TIMEOUT", 1),
    ],
)
async def test_only_retries_provider_503_within_one_deadline(
    monkeypatch: pytest.MonkeyPatch, steps: list[int | str], expected: str, calls: int
) -> None:
    def reply(step: int | str) -> object:
        if isinstance(step, int):
            error = errors.ServerError if step >= 500 else errors.ClientError
            return error(step, {"error": {"message": "busy"}})
        if step == "timeout":
            return TimeoutError()
        answer = {
            "outcome": "suggestion",
            "industryCode": "fashion",
            "name": None,
            "reason": "Bán áo.",
        }
        usage = SimpleNamespace(
            prompt_token_count=20, candidates_token_count=8, thoughts_token_count=0
        )
        return SimpleNamespace(
            text=json.dumps(answer) if step == "ok" else "{", usage_metadata=usage
        )

    generate = AsyncMock(side_effect=list(map(reply, steps)))
    client = SimpleNamespace(aio=SimpleNamespace(models=SimpleNamespace(generate_content=generate)))
    factory = Mock(return_value=client)
    monkeypatch.setattr(gemini_store_designer.genai, "Client", factory)
    designer = gemini_store_designer.GeminiStoreDesigner("unused", "test")
    service = StoreBuilderService(designer, seconds=0.05 if expected == "TIMEOUT" else 40)
    delay = AsyncMock()
    if expected != "TIMEOUT":
        monkeypatch.setattr("asyncio.sleep", delay)
    try:
        _, usage = await service.intake(IntakeRequest(description="Bán áo"))
        assert expected == "OK"
        assert (usage.inputTokens, usage.outputTokens) == (40, 16)
    except DesignFailed as failure:
        assert failure.code == expected
        assert failure.usage
        usage = failure.usage
    assert usage.calls == generate.await_count == calls
    if expected != "TIMEOUT" and 503 in steps:
        delay.assert_awaited_once()
        assert 1 <= delay.await_args.args[0] <= 2
    assert factory.call_args.kwargs["http_options"].retry_options.attempts == 1
