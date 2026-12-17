"""Shared wire examples prove Python/Zod agree; no model or service is needed."""

import copy
import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from app.api.chat_dto import LegacyChatRequest
from tests.contract_registry import CONTRACTS

FIXTURES = json.loads(
    (Path(__file__).parents[3] / "contracts/chatbot-agent.v1.json").read_text(encoding="utf-8")
)


@pytest.mark.parametrize("example", FIXTURES["examples"].values(), ids=FIXTURES["examples"])
def test_valid_shared_contract(example: dict) -> None:
    model = CONTRACTS[example["contract"]]
    result = model.validate_python(example["payload"])
    assert result is not None


@pytest.mark.parametrize("case", FIXTURES["invalid"], ids=lambda case: case["name"])
def test_invalid_shared_contract(case: dict) -> None:
    example = FIXTURES["examples"][case["base"]]
    value = copy.deepcopy(example["payload"])
    value.update(case.get("patch", {}))
    for key in case.get("remove", []):
        value.pop(key)
    with pytest.raises(ValidationError):
        CONTRACTS[example["contract"]].validate_python(value)


def test_message_limit_counts_unicode_codepoints_after_trimming() -> None:
    assert LegacyChatRequest(message="  " + "😊" * 2000 + "  ").message == "😊" * 2000
    with pytest.raises(ValidationError):
        LegacyChatRequest(message="😊" * 2001)


def test_all_contracts_export_json_schema_without_provider_dependencies() -> None:
    for adapter in CONTRACTS.values():
        schema = adapter.json_schema()
        assert schema
