"""Kiểm câu trả lời của mô hình trước khi gửi về. API kiểm lại lần nữa bằng cùng luật."""

import re
import unicodedata
from collections.abc import Iterator
from typing import Any

from pydantic import TypeAdapter, ValidationError

from app.application.contracts.store_builder import (
    AddBlock,
    Change,
    ChangeQuestion,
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
_COMMERCE = re.compile(
    r"\b(?:"
    r"giá \d+|giảm giá|giam gia|giảm \d+|giá (?:chỉ|từ|tốt|rẻ|sốc|bán|ưu đãi)"
    r"|gia (?:chi tu|tot|re|soc)"
    r"|ưu đãi|uu dai|khuyến m[ãạ]i|khuyen mai|miễn phí|mien phi|free ?ship|sale|rẻ nhất|re nhat"
    r"|bảo hành|bao hanh|cam kết|cam ket|đổi trả|doi tra|hoàn tiền|hoan tien|đổi hàng|trả hàng"
    r"|giao (?:hàng|nhanh|tận|trong|miễn|tốc|toàn|hỏa)|giao (?:hang|tan)|vận chuyển|van chuyen|ship"
    r"|còn hàng|con hang|có hàng|hết hàng|sẵn hàng|hàng có sẵn|sẵn kho|tồn kho|có sẵn hôm nay"
    r"|còn \d+ (?:sản phẩm|món|chiếc|cái|suất)"
    r")\b"
)
_MONEY = re.compile(
    r"\d+(?:[.,]\d+)*\s*(?:%|₫|(?:đ|d|vnđ|vnd|k|triệu|trieu|nghìn|ngàn|nghin"
    r"|đồng(?! hồ)|dong(?! ho))\b)"
    r"|\b\d{1,3}(?:[.,]\d{3}){1,2}\b|https?:|www\."
)
_FACTS = re.compile(
    r"\b(?:"
    r"đà nẵng|hà nội|sài gòn|tp\.? ?hcm|hồ chí minh|đà lạt|huế|cần thơ|hải phòng"
    r"|nha trang|vũng tàu|hải dương"
    r"|địa chỉ:?\s*\d+(?: [^\W\d_]+){0,4}|(?:phố|đường|số) \d+(?: [^\W\d_]+){0,4}"
    r"|\d+ (?:đường|phố) [^\W\d_]+(?: [^\W\d_]+){0,3}"
    r"|\d+ năm(?! tuổi)|từ năm \d+|năm kinh nghiệm|thành lập(?: năm \d+)?"
    r"|chứng (?:nhận|chỉ)(?: [\w-]+(?: \d+)?)?|đạt chuẩn(?: [\w-]+)?"
    r"|(?:nhập khẩu|xuất xứ|sản xuất)(?: (?:từ|tại|ở))?(?: [^\W\d_]+)?"
    r"|chính (?:hiệu|hãng)|chinh hang|đại lý độc quyền"
    r"|uy tín(?: lâu năm)?|(?:hàng )?(?:nghìn|ngàn|triệu|\d+) khách(?: hàng)? tin dùng|tin dùng"
    r"|chất lượng số (?:một|1)|nguyên liệu tự nhiên|an toàn cho bé"
    r"|thương hiệu (?:nổi tiếng|hàng đầu)"
    r"|apple|samsung|iphone|nike|adidas|sony|ikea|iso(?: \d+)?|haccp"
    r")\b"
)
_BRAND = re.compile(
    r"(?:[Tt]hương hiệu|[Nn]hãn hiệu|[Hh]ãng)\s+(\w[\w-]*)|\b(?!USB\d)([A-Z][\w-]*\d[\w-]*)\b"
)


def _words(text: str) -> str:
    return " " + re.sub(r"[\W_]+", " ", text.lower()).strip() + " "


_QUANTITY = re.compile(r"\d+(?:[.,]\d+)*(?:\s*(?:tháng|năm|tuần|ngày|giờ|phút|%|₫))?")


_CONDITIONS = re.compile(
    r"(?:bảo hành|đổi trả|giao hàng) (?:trọn đời|tận nơi|tận nhà|toàn quốc|hỏa tốc|không điều kiện)"
)


def _terms(text: str) -> set[str]:
    return {
        term
        for pattern in (_COMMERCE, _MONEY, _QUANTITY, _CONDITIONS)
        for term in pattern.findall(text)
    }


_WRITE = re.compile(
    r"\b(?:ghi|thêm|đưa|hiện|chèn|hiển thị|viết|đặt|để|đăng|sửa|đổi|tiêu đề|nội dung)\b"
)
_PRICE = re.compile(r"\bgiá(?: (?:sản phẩm|mặt hàng|từng món|lên|trên|vào)|$)\b")


def commercial_request(text: str) -> bool:
    """Chỉ hướng dẫn nhập tay khi chủ shop muốn đưa thông tin bán hàng lên trang."""
    value = " ".join(unicodedata.normalize("NFC", text).lower().split())
    for clause in re.split(r"[,;!?]|\.(?!\d)", value):
        if re.search(r"\b(?:bỏ|xóa|xoá|gỡ|ẩn|đừng|không cần|không ghi|giữ nguyên)\b", clause):
            continue
        claim = _COMMERCE.search(clause) or _MONEY.search(clause)
        if claim and (
            not clause[: claim.start()].strip() or _WRITE.search(clause[: claim.start()])
        ):
            return True
        price = _PRICE.search(clause.strip())
        if price and re.search(
            r"\b(?:ghi|thêm|đưa|hiện|chèn|hiển thị|viết|đặt|để|đăng) (?:thêm |mức |bảng )?$",
            clause.strip()[: price.start()],
        ):
            return True
    return False


def manual_question() -> ChangeQuestion:
    return ChangeQuestion(
        outcome="question",
        question=(
            "Mình không thể tự ghi nội dung này lên trang. Bạn có thể vào Chỉnh trang để sửa "
            "tiêu đề hoặc nhập nội dung ở mục Giới thiệu. Bạn muốn mình sửa phần nào khác?"
        ),
    )


def supported_edits_question() -> ChangeQuestion:
    return ChangeQuestion(
        outcome="question",
        question=(
            "Mình chỉ sửa được màu, kiểu chữ, các khối trang chủ, cách bày danh sách "
            "và trang chi tiết. Bạn muốn sửa phần nào?"
        ),
    )


def check_copy(text: str, evidence: str, *, question: bool = False) -> None:
    original = " ".join(unicodedata.normalize("NFC", text).split())
    value = original.lower()
    if question:
        owner = " ".join(unicodedata.normalize("NFC", evidence).lower().split())
        if re.search(r"https?:|www\.", value) or not _terms(value) <= _terms(owner):
            raise UnusableProposal("promise", text)
    elif match := _COMMERCE.search(value) or _MONEY.search(value):
        # Gửi lại cụm vi phạm kèm thời hạn, không yêu cầu bỏ cả tên mặt hàng.
        phrase = re.split(r"[,;!?]|\.(?!\d)|\s+và\s+", original[match.start() :], maxsplit=1)[0]
        raise UnusableProposal("promise", phrase.strip())
    known = [_words(line) for line in unicodedata.normalize("NFC", evidence).split("\n")]
    claims = _FACTS.findall(value)
    for brand, model in _BRAND.findall(original):
        if model or brand[0].isupper():
            claims.append(brand or model)
    if any(not any(_words(claim) in line for line in known) for claim in claims):
        raise UnusableProposal("promise", text)


class UnusableProposal(Exception):
    def __init__(self, reason: str, detail: str = "") -> None:
        super().__init__(f"{reason}: {detail}" if detail else reason)
        self.reason = reason
        self.detail = detail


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


def _check(request: ProposeRequest, page: StorePage, evidence: str) -> None:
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
        if text not in own:
            check_copy(text, evidence)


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


_COLOUR = re.compile(
    r"(?:\b(?:nen|tong|tone|giao dien|trang) (?:mau )?"
    r"|(?:^|[,.;!?]\s*|\b(?:thich|chon|muon|lam|dung|hoac) )mau |\b(?:chon|thich|muon) (?=xanh ))"
    r"(xanh (?:la|reu|luc|duong|bien|lam)|hong|kem)\b"
)
_NEGATIVE = re.compile(
    r"\b(?:khong|dung|tranh|bo|hoac)\b[^,.;!?]{0,15}\b(?:nen|mau|tong|tone|xanh|hong|kem)\b"
)
_NO_PHOTO = re.compile(
    r"\b(?:chua|khong|thieu|it)\b.{0,28}\b(?:anh|hinh|banner)\b"
    r"|\b(?:anh|hinh|banner)\b.{0,18}\b(?:chua|khong) co\b"
)
_SEARCH = re.compile(r"\b(?:(?:o|cho|muc|thanh) tim kiem|search)\b")
_PICKUP = re.compile(
    r"\b(?:(?:diem|noi) nhan|dia chi lay hang|(?:toi|den|ghe|qua) "
    r"(?:(?:dau|shop|tiem|cua hang) )?lay|tu (?:qua )?cho)\b"
)
_NO_PICKUP = re.compile(
    r"\b(?:khong|dung|bo) (?:(?:can|muon|them|ghi|hien|thi|co|cho|khach|muc|khoi|phan) )*"
    rf"{_PICKUP.pattern}|{_PICKUP.pattern}(?: hang)?(?: thi)? khong can\b"
)
_NO_SEARCH = re.compile(
    r"\b(?:khong|dung|bo|thieu) (?:(?:can|co|them|chon|dung|dat) )*"
    r"(?:(?:o|cho|muc|thanh) )?(?:tim kiem|search)\b"
)


def _fold(text: str) -> str:
    text = re.sub(r"\bdùng\b", "chọn", text, flags=re.I)
    decomposed = unicodedata.normalize("NFD", text.lower().replace("đ", "d"))
    return "".join(c for c in decomposed if not unicodedata.combining(c))


def _palette(name: str) -> str:
    if name in ("hong", "kem"):
        return "rose" if name == "hong" else "cream"
    return "green" if name.endswith(("la", "reu", "luc")) else "blue"


def _preferences(description: str, proposal: OptionsProposal, has_photos: bool) -> None:
    words = _fold(description)
    palettes = {_palette(name) for name in _COLOUR.findall(words)}
    wants_search = _SEARCH.search(words) and not _NO_SEARCH.search(words)
    # Tránh hiểu nhầm "điểm nhấn", "tôi lấy", "từ chỗ" và "tủ cho" khi bỏ dấu.
    location = _fold(re.sub(r"\b(?:nhấn|tôi|từ|tủ)\b", "_", description, flags=re.I))
    wants_pickup = _PICKUP.search(location) and not _NO_PICKUP.search(location)
    for option in proposal.options:
        page = option.page
        if len(palettes) == 1 and not _NEGATIVE.search(words) and page.palette not in palettes:
            raise UnusableProposal("palette", f"Dùng màu {next(iter(palettes))} cho cả ba trang.")
        if wants_search and not any(b.type == "search" for b in page.home):
            raise UnusableProposal("search", "Cả ba trang cần ô tìm kiếm, sửa cả lời giải thích.")
        if wants_pickup and not any(b.type == "pickup" for b in page.home):
            raise UnusableProposal("pickup", "Cả ba trang cần khối pickup, sửa cả lời giải thích.")
        if (
            option.recommended
            and not has_photos
            and _NO_PHOTO.search(words)
            and any(b.type == "hero" and b.style == "photo" for b in page.home)
        ):
            raise UnusableProposal("needs_photos", "Gợi ý trang không cần ảnh lớn.")


_FEATURES = {
    "search": "tim kiem",
    "categories": "danh muc",
    "photo": "(?:anh|hinh|banner) (?:bia )?(?:lon|to|bu)",
}
_ABSENT = r"\b(?:khong co|khong dat|(?<!gioi )thieu|chua co|khong hien thi)\b"
_LABEL = r"(?:(?:khoi|o|thanh|muc|cong cu|tinh nang|phan|hinh|khu vuc|nut|danh sach) ){0,2}"
_TOP = re.compile(r"\b(?:dau trang|ngay dau|o dau|tren cung|vi tri dau tien)\b")


def _denies(text: str, name: str, first: bool) -> bool:
    words = re.sub(r"(dau trang|tren cung),", r"\1", _fold(text))
    for clause in re.split(r"[,.;!?]", words):
        if not first and _TOP.search(clause):
            continue
        if re.search(rf"{_ABSENT} {_LABEL}{name}\b|\b{name} {_ABSENT}", clause):
            return True
    return False


def explanation_problem(proposal: OptionsProposal) -> str | None:
    """Chỉ xét sau khi cả ba trang đã qua các luật bắt buộc."""
    for i, option in enumerate(proposal.options, 1):
        blocks = [
            "photo" if b.type == "hero" and b.style == "photo" else b.type for b in option.page.home
        ]
        for feature, name in _FEATURES.items():
            if feature not in blocks:
                if re.search(rf"\b{name}\b", _fold(option.title)):
                    return f"Phương án {i}: tên nhắc {feature} nhưng trang không có."
                continue
            if any(
                _denies(text, name, blocks[0] == feature)
                for text in (option.reason, option.tradeoff, option.title)
            ):
                return f"Phương án {i}: trang có {feature}, sửa lời mô tả cho khớp."
    return None


def _needs_goods(request: OptionsRequest, question: str) -> bool:
    """Chỉ hỏi mặt hàng khi danh sách và mô tả đều chưa nêu rõ."""
    if request.products or request.categories or "?" not in question:
        return False
    if not re.search(
        r"\b(?:ban gi|ban nhung gi|mat hang|san pham|nganh hang|loai hang|kinh doanh gi)\b",
        _fold(question),
    ):
        return False
    # Giữ "bàn" và "dép" khi bỏ từ đệm "bán" và "đẹp".
    description = re.sub(r"\b(?:bán|ban|đẹp|dep)\b", " ", request.description.lower())
    for pattern in (_COMMERCE, _MONEY, _QUANTITY):
        description = pattern.sub(" ", description)
    words = _COLOUR.sub(" ", _fold(description))
    other = re.sub(
        r"\b(?:shop|tiem|cua hang|trang|mo|tao|dung|lam|giup|ho|minh|toi|em|anh|chi|"
        r"cho|nhe|nha|a|muon|can|mot|moi|online|hang|san pham|chua|biet|gi|don gian)\b",
        " ",
        words,
    )
    return not re.search(r"\w", other)


_OBSTACLE = re.compile(
    r"\b(?:chua|khong (?:the|ho tro|co|ro|biet|lam duoc|duoc|cho phep|xac dinh)|"
    r"bi khoa|(?:dang|da)(?: duoc)? khoa|duoc khoa|khoa (?:lai|phan|mau|trang|kieu)"
    r"|thieu|can biet|can them|"
    r"chi (?:co the|ho tro|sua duoc)|vuot qua|gioi han|khong nam trong)\b"
)


def _check_question(question: str) -> None:
    words = _fold(question)
    obstacle = _OBSTACLE.search(words)
    if (
        not words.endswith("?")
        or not obstacle
        or not re.search(
            r"\b(?:ban|anh|chi|minh|co muon|hay|chon|nao|gi|duoc khong|nhe)\b",
            words[obstacle.end() :],
        )
    ):
        raise UnusableProposal(
            "incomplete_question",
            "Nêu rõ trở ngại hoặc thông tin còn thiếu trước khi hỏi bước tiếp theo.",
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
    words = request.description if isinstance(request, OptionsRequest) else request.instruction
    evidence = "\n".join(
        [request.shopName, words, *(item.name for item in [*request.products, *request.categories])]
    )
    if isinstance(proposal, OptionsProposal):
        if not isinstance(request, OptionsRequest):
            raise UnusableProposal("wrong_answer", "expected changes or a question")
        for option in proposal.options:
            for text in (option.reason, option.title, option.tradeoff):
                check_copy(text, evidence)
            _check(request, option.page, evidence)
        if sum(option.recommended for option in proposal.options) != 1:
            raise UnusableProposal("one_recommendation")
        if len({_layout_key(option.page) for option in proposal.options}) != 3:
            raise UnusableProposal("same_layout")
        _preferences(request.description, proposal, request.hasPhotos)
        return proposal, None
    if not isinstance(proposal, Changes):
        if isinstance(request, RefineRequest) and commercial_request(words):
            return manual_question(), None
        if isinstance(request, OptionsRequest) and not _needs_goods(request, proposal.question):
            raise UnusableProposal(
                "wrong_answer",
                "Bỏ qua lời bán hàng, trả đủ ba phương án theo mô tả, không hỏi lại.",
            )
        check_copy(proposal.question, words, question=True)
        if isinstance(request, RefineRequest):
            _check_question(proposal.question)
        return proposal, None
    check_copy(proposal.reason, evidence)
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
    _check(request, page, evidence)
    changed = [part for part in PARTS if before[part] != after[part]]
    if not changed:
        raise UnusableProposal("no_change")
    if touched := set(changed) & set(request.locked):
        raise UnusableProposal("locked", ", ".join(sorted(touched)))
    return proposal, page
