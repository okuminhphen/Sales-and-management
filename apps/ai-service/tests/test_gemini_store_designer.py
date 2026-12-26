from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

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
