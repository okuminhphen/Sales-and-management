"""Mẫu dùng chung với API cho trợ lý dựng cửa hàng và cấu hình trang phiên bản 2."""

import copy
import json
from pathlib import Path
from typing import Any

import pytest
from pydantic import TypeAdapter, ValidationError

from app.application.contracts.store_builder import (
    IntakeRequest,
    IntakeResult,
    Proposal,
    ProposeRequest,
)
from app.application.contracts.store_page import StorePage, page_problems
from app.application.page_proposal import UnusableProposal, read_proposal

CONTRACTS = Path(__file__).parents[3] / "contracts"
SHARED = json.loads((CONTRACTS / "store-builder.v1.json").read_text(encoding="utf-8"))
PAGES = json.loads((CONTRACTS / "storefront-config.v2.json").read_text(encoding="utf-8"))
ADAPTERS: dict[str, TypeAdapter[Any]] = {
    "intake_request": TypeAdapter(IntakeRequest),
    "intake_result": TypeAdapter(IntakeResult),
    "propose_request": TypeAdapter(ProposeRequest),
    "proposal": TypeAdapter(Proposal),
}


TAGS = ("type", "source", "to", "do", "outcome", "kind")


def places(error: ValidationError, payload: Any) -> list[str]:
    """Pydantic adds the tag of a union to a place, and Zod names the field that holds it."""
    found = []
    for issue in error.errors():
        value, place, used = payload, [], set()
        for part in issue["loc"]:
            level = value if isinstance(value, dict) else {}
            tag = next((tag for tag in TAGS if tag not in used and level.get(tag) == part), None)
            if tag:
                used.add(tag)
                continue
            place.append(str(part))
            inside = part in level or (isinstance(value, list) and isinstance(part, int))
            value, used = value[part] if inside else None, set()
        if issue["type"].startswith("union_tag"):
            place.append(issue["ctx"]["discriminator"].strip("'"))
        found.append(".".join(place))
    return found


def refused_at(contract: str, payload: Any) -> list[str]:
    try:
        ADAPTERS[contract].validate_python(payload)
    except ValidationError as error:
        return places(error, payload)
    return []


@pytest.mark.parametrize("example", SHARED["examples"].values(), ids=SHARED["examples"])
def test_accepts_the_shared_examples(example: dict[str, Any]) -> None:
    assert refused_at(example["contract"], example["payload"]) == []


@pytest.mark.parametrize("case", SHARED["invalid"], ids=lambda case: case["name"])
def test_refuses_the_shared_invalid_cases(case: dict[str, Any]) -> None:
    example = SHARED["examples"][case["base"]]
    wrong = {**example["payload"], **case.get("patch", {})}
    for key in case.get("remove", []):
        del wrong[key]
    assert refused_at(example["contract"], wrong) == [case["at"]]


@pytest.mark.parametrize("case", SHARED["invalidChanges"], ids=lambda case: case["name"])
def test_knows_no_other_change(case: dict[str, Any]) -> None:
    payload = {"outcome": "changes", "reason": "Theo yêu cầu.", "changes": [case["change"]]}
    assert refused_at("proposal", payload)


def answer_of(case: dict[str, Any]) -> dict[str, Any]:
    payload = copy.deepcopy(SHARED["examples"][case["use"]]["payload"])
    for index, option in enumerate(payload.get("options", [])):
        if case.get("sameBlocks"):
            option["page"]["home"] = copy.deepcopy(payload["options"][0]["page"]["home"])
        if "recommended" in case:
            option["recommended"] = index in case["recommended"]
        if "block" in case and index == 1:
            option["page"]["home"].append(case["block"])
    return payload


def request_of(name: str, **changes: Any) -> Any:
    payload = {**copy.deepcopy(SHARED["examples"][name]["payload"]), **changes}
    return ADAPTERS["propose_request"].validate_python(payload)


@pytest.mark.parametrize("case", SHARED["refused"], ids=lambda case: case["name"])
def test_refuses_an_answer_the_shop_may_not_use(case: dict[str, Any]) -> None:
    with pytest.raises(UnusableProposal) as refusal:
        read_proposal(request_of(case["request"]), answer_of(case))
    assert refusal.value.reason == case["code"]


def test_accepts_three_options_and_a_question() -> None:
    examples = SHARED["examples"]
    read_proposal(request_of("options request"), examples["three options"]["payload"])
    read_proposal(request_of("refine request"), examples["question about a change"]["payload"])


def test_applies_changes_like_the_api() -> None:
    applied = SHARED["applied"]
    request = request_of(applied["request"], locked=applied["locked"])
    before = request.page.model_copy(deep=True)
    page = read_proposal(request, SHARED["examples"][applied["use"]]["payload"])[1]
    assert page is not None
    assert page.model_dump(exclude_none=True) == applied["page"]
    assert request.page == before


def config_places(solution: str, page: dict[str, Any]) -> list[str]:
    try:
        parsed = StorePage.model_validate(page)
    except ValidationError as error:
        return places(error, page)
    choices = PAGES["solutions"][solution]
    return page_problems(parsed, solution, set(choices["fields"]), set(choices["kinds"]))


@pytest.mark.parametrize("case", PAGES["blocks"], ids=lambda case: case["name"])
def test_accepts_every_shared_block(case: dict[str, Any]) -> None:
    page = {**PAGES["page"], "home": [case["block"]]}
    assert config_places(case["solution"], page) == []
    assert StorePage.model_validate(page).model_dump(exclude_none=True) == page


@pytest.mark.parametrize("case", PAGES["invalidBlocks"], ids=lambda case: case["name"])
def test_refuses_every_invalid_shared_block(case: dict[str, Any]) -> None:
    page = {**PAGES["page"], "home": [case["block"]]}
    assert config_places(case["solution"], page) == [f"home.0.{case['at']}"]


@pytest.mark.parametrize("case", PAGES["invalidPages"], ids=lambda case: case["name"])
def test_refuses_every_invalid_shared_page(case: dict[str, Any]) -> None:
    page = {**PAGES["page"], **case.get("patch", {})}
    for key in case.get("remove", []):
        del page[key]
    assert config_places(case["solution"], page) == [case["at"]]
