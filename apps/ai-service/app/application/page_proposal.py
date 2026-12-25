"""Kiểm câu trả lời của mô hình trước khi gửi về. API kiểm lại lần nữa bằng cùng luật."""

import re
from collections.abc import Iterator
from typing import Any

from pydantic import TypeAdapter, ValidationError

from app.application.contracts.store_builder import (
    AddBlock,
    Change,
    Changes,
    MoveBlock,
    OptionsRequest,
    Proposal,
    ProposeRequest,
    RefineRequest,
    RemoveBlock,
    ReplaceBlock,
    SetDetail,
    SetFacets,
    SetFonts,
    SetListing,
    SetPalette,
)
from app.application.contracts.store_builder import Options as OptionsProposal
from app.application.contracts.store_page import StorePage, page_problems

PROPOSAL: TypeAdapter[Any] = TypeAdapter(Proposal)
PARTS = ("palette", "fontPair", "home", "listing", "detail")
# Ưu đãi, giá, tồn và bảo hành lấy từ dữ liệu của shop, không lấy từ mô hình.
_PROMISE = re.compile(
    r"giảm giá|khuyến m[ãạ]i|miễn phí|freeship|bảo hành|cam kết|đổi trả|hoàn tiền|còn hàng"
    r"|rẻ nhất|\d\s*%|\d\s*(?:₫|đ|vnđ|vnd|k|triệu|nghìn)(?!\w)|https?:|www\.",
    re.IGNORECASE,
)


class UnusableProposal(Exception):
    def __init__(self, reason: str, detail: str = "") -> None:
        super().__init__(f"{reason}: {detail}" if detail else reason)
        self.reason = reason


def _strings(value: Any) -> Iterator[str]:
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict | list):
        for item in value.values() if isinstance(value, dict) else value:
            yield from _strings(item)


def _references(page: StorePage) -> set[str]:
    found: set[str] = set()
    for block in page.model_dump(exclude_none=True)["home"]:
        places = {**block, **block.get("action", {})}
        found |= {f"category:{id_}" for id_ in places.get("categoryIds", [])}
        found |= {f"product:{id_}" for id_ in places.get("productIds", [])}
        for key, of in (("categoryId", "category"), ("productId", "product")):
            if key in places:
                found.add(f"{of}:{places[key]}")
        if "imageAssetId" in places:
            found.add(f"asset:{places['imageAssetId']}")
    return found


def _check(request: ProposeRequest, page: StorePage) -> None:
    problems = page_problems(
        page,
        request.solution,
        {field.code for field in request.fields},
        {kind.code for kind in request.kinds},
    )
    if problems:
        raise UnusableProposal("invalid_page", ", ".join(problems))
    known = _references(request.page)
    known |= {f"category:{category.id}" for category in request.categories}
    known |= {f"product:{product.id}" for product in request.products}
    if unknown := _references(page) - known:
        raise UnusableProposal("not_in_shop", ", ".join(sorted(unknown)))
    own = set(_strings(request.page.model_dump()["home"]))
    for text in _strings(page.model_dump()["home"]):
        if text not in own and _PROMISE.search(text):
            raise UnusableProposal("promise", text)


def _apply(page: dict[str, Any], change: Change) -> None:
    home = page["home"]

    def within(index: int, end: int) -> int:
        if index >= end:
            raise UnusableProposal("invalid_page", f"home.{index}")
        return index

    match change:
        case SetPalette():
            page["palette"] = change.palette
        case SetFonts():
            page["fontPair"] = change.fontPair
        case SetListing():
            page["listing"]["layout"] = change.layout
        case SetFacets():
            page["listing"]["facets"] = change.facets
        case SetDetail():
            page["detail"]["layout"] = change.layout
        case AddBlock():
            home.insert(within(change.at, len(home) + 1), change.block.model_dump())
        case ReplaceBlock():
            home[within(change.at, len(home))] = change.block.model_dump()
        case RemoveBlock():
            home.pop(within(change.at, len(home)))
        case MoveBlock():
            target = within(change.to, len(home))
            home.insert(target, home.pop(within(change.from_, len(home))))


def _layout_key(page: StorePage) -> tuple[tuple[str, ...], ...]:
    """Hai trang cùng khóa chỉ khác chữ và màu."""
    return tuple(
        (block.type, getattr(block, "source", ""), getattr(block, "field", ""))
        for block in page.home
    )


def read_proposal(
    request: OptionsRequest | RefineRequest, answer: Any
) -> tuple[Any, StorePage | None]:
    """Trả đề xuất đã kiểm và trang sau khi sửa (nếu là yêu cầu sửa)."""
    try:
        proposal = PROPOSAL.validate_python(answer)
    except ValidationError as error:
        first = error.errors()[0]
        where = ".".join(str(part) for part in first["loc"])
        raise UnusableProposal("invalid_page", f"{where}: {first['msg']}") from error
    if isinstance(proposal, OptionsProposal):
        if not isinstance(request, OptionsRequest):
            raise UnusableProposal("wrong_answer", "expected changes or a question")
        for option in proposal.options:
            _check(request, option.page)
        if sum(option.recommended for option in proposal.options) != 1:
            raise UnusableProposal("one_recommendation")
        if len({_layout_key(option.page) for option in proposal.options}) != 3:
            raise UnusableProposal("same_layout")
        return proposal, None
    if not isinstance(proposal, Changes):
        return proposal, None
    if not isinstance(request, RefineRequest):
        raise UnusableProposal("wrong_answer", "expected three options or a question")
    before = request.page.model_dump()
    after = request.page.model_copy(deep=True).model_dump()
    for change in proposal.changes:
        _apply(after, change)
    try:
        page = StorePage.model_validate(after)
    except ValidationError as error:
        raise UnusableProposal("invalid_page", str(error.errors()[0]["loc"])) from error
    _check(request, page)
    changed = [part for part in PARTS if before[part] != after[part]]
    if not changed:
        raise UnusableProposal("no_change")
    if touched := set(changed) & set(request.locked):
        raise UnusableProposal("locked", ", ".join(sorted(touched)))
    return proposal, page
