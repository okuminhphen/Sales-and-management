"""Kết quả chat/sản phẩm của application, dùng khi đóng gói phản hồi HTTP."""

from typing import Annotated, TypedDict

from pydantic import Field, StringConstraints

from app.application.contracts.validation import EntityId, ImageUrl, Money, StrictContract


class PublicProduct(TypedDict):
    product_id: str
    name: str
    description: str
    price: str
    images: list[str] | str | None
    category_name: str


class ChatReply(TypedDict):
    reply: str
    products: list[PublicProduct]


class ProductPayload(StrictContract):
    product_id: EntityId
    name: Annotated[str, StringConstraints(min_length=1, max_length=255)]
    description: Annotated[str, StringConstraints(max_length=10000)]
    price: Money
    images: Annotated[list[ImageUrl], Field(max_length=20)] | ImageUrl | None
    category_name: Annotated[str, StringConstraints(min_length=1, max_length=255)]
