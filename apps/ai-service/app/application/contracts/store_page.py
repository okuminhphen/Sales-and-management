"""Cấu hình trang phiên bản 2, cùng luật với `storefront-config.ts` của API."""

from collections.abc import Iterable
from typing import Annotated, Literal

from pydantic import Field, StringConstraints

from app.application.contracts.validation import EntityId, StrictContract

_PLAIN = r"^[^<>\x00-\x1f\x7f-\x9f]+$"
_PARAGRAPH = r"^[^<>\x00-\x09\x0b-\x1f\x7f-\x9f]+$"


def plain_text(low: int, high: int, pattern: str = _PLAIN) -> StringConstraints:
    return StringConstraints(
        strip_whitespace=True, min_length=low, max_length=high, pattern=pattern
    )


Title = Annotated[str, plain_text(2, 100)]
Label = Annotated[str, plain_text(2, 40)]
Ids = Annotated[list[EntityId], Field(min_length=1, max_length=12)]
Limit = Literal[4, 8, 12]
Solution = Literal["fashion", "electronics", "furniture", "general"]
Palette = Literal["rose", "blue", "cream", "green"]
FontPair = Literal["clean", "book"]
ListingLayout = Literal["portrait", "square", "wide", "rows"]
DetailLayout = Literal["galleryFirst", "specsFirst"]
Code = Annotated[str, Field(min_length=1, max_length=40)]


class ToProducts(StrictContract):
    label: Label
    to: Literal["products"]


class ToCategory(StrictContract):
    label: Label
    to: Literal["category"]
    categoryId: EntityId


class ToProduct(StrictContract):
    label: Label
    to: Literal["product"]
    productId: EntityId


class Hero(StrictContract):
    type: Literal["hero"]
    style: Literal["photo", "plain"]
    title: Title
    text: Annotated[str, plain_text(2, 200)] | None = None
    imageAssetId: EntityId | None = None
    action: Annotated[ToProducts | ToCategory | ToProduct, Field(discriminator="to")] | None = None


class Search(StrictContract):
    type: Literal["search"]
    title: Title


class Categories(StrictContract):
    type: Literal["categories"]
    title: Title
    style: Literal["tiles", "chips"]
    categoryIds: Ids | None = None


class ProductsByStock(StrictContract):
    type: Literal["products"]
    title: Title
    source: Literal["newest", "available"]
    limit: Limit


class ProductsOfCategory(StrictContract):
    type: Literal["products"]
    title: Title
    source: Literal["category"]
    categoryId: EntityId
    limit: Limit


class PickedProducts(StrictContract):
    type: Literal["products"]
    title: Title
    source: Literal["picked"]
    productIds: Ids


class Finder(StrictContract):
    type: Literal["finder"]
    title: Title
    field: Code
    categoryId: EntityId | None = None


class Compare(StrictContract):
    type: Literal["compare"]
    title: Title
    productKind: Code


class Story(StrictContract):
    type: Literal["story"]
    title: Title
    text: Annotated[str, plain_text(2, 600, _PARAGRAPH)]
    imageAssetId: EntityId | None = None


class Pickup(StrictContract):
    type: Literal["pickup"]
    title: Title


Products = Annotated[
    ProductsByStock | ProductsOfCategory | PickedProducts, Field(discriminator="source")
]
Block = Annotated[
    Hero | Search | Categories | Products | Finder | Compare | Story | Pickup,
    Field(discriminator="type"),
]


class Listing(StrictContract):
    layout: ListingLayout
    facets: list[Code]


class Detail(StrictContract):
    layout: DetailLayout


class StorePage(StrictContract):
    schemaVersion: Literal[2]
    palette: Palette
    fontPair: FontPair
    home: list[Block] = Field(min_length=1, max_length=8)
    listing: Listing
    detail: Detail


_ONCE = {"hero", "search", "compare", "pickup"}


def _repeated(values: Iterable[str]) -> list[int]:
    seen: set[str] = set()
    places = []
    for index, value in enumerate(values):
        if value in seen:
            places.append(index)
        seen.add(value)
    return places


def page_problems(page: StorePage, solution: str, fields: set[str], kinds: set[str]) -> list[str]:
    """Những chỗ đúng dạng nhưng không dùng được cho giải pháp này. Rỗng là dùng được."""
    problems = [
        f"listing.facets.{index}"
        for index, facet in enumerate(page.listing.facets)
        if facet not in fields
    ]
    problems += [f"listing.facets.{index}" for index in _repeated(page.listing.facets)]
    seen: set[str] = set()
    for index, block in enumerate(page.home):
        at = f"home.{index}"
        if block.type in _ONCE and block.type in seen:
            problems.append(at)
        seen.add(block.type)
        if isinstance(block, Categories):
            repeated = _repeated(block.categoryIds or [])
            problems += [f"{at}.categoryIds.{place}" for place in repeated]
        elif isinstance(block, PickedProducts):
            problems += [f"{at}.productIds.{place}" for place in _repeated(block.productIds)]
        elif isinstance(block, Finder):
            if block.field not in fields:
                problems.append(f"{at}.field")
            # Danh sách chung của cửa hàng tổng hợp không lọc theo thuộc tính.
            if solution == "general" and block.categoryId is None:
                problems.append(f"{at}.categoryId")
        elif isinstance(block, Compare) and block.productKind not in kinds:
            problems.append(f"{at}.productKind" if kinds else f"{at}.type")
    return problems
