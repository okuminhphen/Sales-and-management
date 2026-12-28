"""Yêu cầu và kết quả giữa API và trợ lý dựng cửa hàng. Mẫu: contracts/store-builder.v1.json."""

import re
from typing import Annotated, Literal

from pydantic import AfterValidator, Field, StringConstraints

from app.application.contracts.store_page import (
    Block,
    Code,
    DetailLayout,
    FontPair,
    ListingLayout,
    Palette,
    Solution,
    StorePage,
    Title,
    plain_text,
)
from app.application.contracts.validation import EntityId, MessageText, StrictContract

# Chỉ đổi cách gọi người được hỏi, giữ các cụm như "thông tin người bán".
_READER = re.compile(
    r"(?P<lead>^|[.!?…,:;]\s*|\b(?:vậy|thì|nếu|hay|hoặc|còn|liệu|mời|xin|mong|"
    r"hỏi|rõ|biết|hiểu|ý|cho|của|theo|giúp|để|với|khi|vì|do|mà|là|rằng)\s+)"
    r"(?:chủ shop|người bán|chủ cửa hàng)\b(?!\s+(?:khác|nào)\b)",
    re.IGNORECASE,
)


def _address_reader(question: str) -> str:
    def pronoun(match: re.Match[str]) -> str:
        lead = match["lead"]
        return lead + ("Bạn" if not lead or lead[0] in ".!?…" else "bạn")

    return _READER.sub(pronoun, question)


Reason = Annotated[str, plain_text(2, 500)]
Question = Annotated[str, plain_text(2, 200), AfterValidator(_address_reader)]
Part = Literal["palette", "fontPair", "home", "listing", "detail"]


class IntakeRequest(StrictContract):
    description: MessageText


class Suggestion(StrictContract):
    outcome: Literal["suggestion"]
    industryCode: Solution
    name: Title | None
    reason: Reason


class IndustryChoice(StrictContract):
    label: Annotated[str, plain_text(2, 60)]
    industryCode: Solution


class IndustryQuestion(StrictContract):
    outcome: Literal["question"]
    question: Question
    choices: list[IndustryChoice] = Field(min_length=2, max_length=4)


class Unsupported(StrictContract):
    outcome: Literal["unsupported"]
    reason: Reason


IntakeResult = Annotated[
    Suggestion | IndustryQuestion | Unsupported, Field(discriminator="outcome")
]


class Coded(StrictContract):
    code: Code
    label: Annotated[str, Field(min_length=1, max_length=100)]


class Named(StrictContract):
    id: EntityId
    name: Annotated[str, Field(min_length=1, max_length=191)]


class AboutShop(StrictContract):
    solution: Solution
    shopName: Annotated[str, Field(min_length=1, max_length=100)]
    page: StorePage
    fields: list[Coded] = Field(max_length=40)
    kinds: list[Coded] = Field(max_length=40)
    categories: list[Named] = Field(max_length=40)
    products: list[Named] = Field(max_length=40)


class OptionsRequest(AboutShop):
    kind: Literal["options"]
    hasPhotos: bool = False
    description: MessageText


class RefineRequest(AboutShop):
    kind: Literal["refine"]
    instruction: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)
    ]
    locked: list[Part] = Field(max_length=5)


ProposeRequest = Annotated[OptionsRequest | RefineRequest, Field(discriminator="kind")]

Place = Annotated[int, Field(ge=0, le=7)]


class SetPalette(StrictContract):
    do: Literal["palette"]
    palette: Palette


class SetFonts(StrictContract):
    do: Literal["fontPair"]
    fontPair: FontPair


class SetListing(StrictContract):
    do: Literal["listing"]
    layout: ListingLayout


class SetFacets(StrictContract):
    do: Literal["facets"]
    facets: list[Code]


class SetDetail(StrictContract):
    do: Literal["detail"]
    layout: DetailLayout


class AddBlock(StrictContract):
    do: Literal["add"]
    at: Place
    block: Block


class ReplaceBlock(StrictContract):
    do: Literal["replace"]
    at: Place
    block: Block


class RemoveBlock(StrictContract):
    do: Literal["remove"]
    at: Place


class MoveBlock(StrictContract):
    do: Literal["move"]
    from_: Place = Field(alias="from")
    to: Place


Change = Annotated[
    SetPalette
    | SetFonts
    | SetListing
    | SetFacets
    | SetDetail
    | AddBlock
    | ReplaceBlock
    | RemoveBlock
    | MoveBlock,
    Field(discriminator="do"),
]


class Option(StrictContract):
    title: Title
    recommended: bool
    reason: Reason
    tradeoff: Reason
    page: StorePage


class Options(StrictContract):
    outcome: Literal["options"]
    options: list[Option] = Field(min_length=3, max_length=3)


class Changes(StrictContract):
    outcome: Literal["changes"]
    reason: Reason
    changes: list[Change] = Field(min_length=1, max_length=12)


class ChangeQuestion(StrictContract):
    outcome: Literal["question"]
    question: Question


Proposal = Annotated[Options | Changes | ChangeQuestion, Field(discriminator="outcome")]


class Usage(StrictContract):
    calls: int = Field(default=0, exclude=True)
    model: Annotated[str, Field(max_length=100)]
    inputTokens: Annotated[int, Field(ge=0)] | None
    outputTokens: Annotated[int, Field(ge=0)] | None
