"""Kiểu và quy tắc validation dùng chung; không gọi HTTP hoặc provider."""

from collections.abc import Hashable
from datetime import datetime
from typing import Annotated
from urllib.parse import urlsplit

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints


def unique[T: Hashable](values: list[T]) -> list[T]:
    if len(set(values)) != len(values):
        raise ValueError("Duplicate values are not allowed")
    return values


def signed_bigint(value: str) -> str:
    if int(value) > 9_223_372_036_854_775_807:
        raise ValueError("Entity ID exceeds signed BIGINT")
    return value


def http_url(value: str) -> str:
    try:
        parsed = urlsplit(value)
        if parsed.scheme not in {"http", "https"} or not parsed.hostname:
            raise ValueError("Expected an HTTP(S) image URL")
    except ValueError as error:
        raise ValueError("Expected an HTTP(S) image URL") from error
    return value


def utc_timestamp(value: str) -> str:
    datetime.strptime(value, "%Y-%m-%dT%H:%M:%S.%fZ")
    return value


OpaqueId = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$")]


EntityId = Annotated[
    str, StringConstraints(pattern=r"^[1-9][0-9]{0,18}$"), AfterValidator(signed_bigint)
]


Money = Annotated[str, StringConstraints(pattern=r"^(0|[1-9][0-9]{0,14})\.[0-9]{4}$")]


MessageText = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)
]


HistoryText = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)
]


ReplyText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=10000)]


ShortText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]


ImageUrl = Annotated[str, StringConstraints(max_length=2048), AfterValidator(http_url)]


CheckedAt = Annotated[
    str,
    StringConstraints(pattern=r"^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z$"),
    AfterValidator(utc_timestamp),
]


Counter = Annotated[int, Field(ge=0, le=2_147_483_647)]


Measurement = Annotated[float, Field(gt=0, le=1000, allow_inf_nan=False)]


SourceIds = Annotated[list[OpaqueId], Field(max_length=20), AfterValidator(unique)]


ProductIds = Annotated[list[EntityId], Field(max_length=50), AfterValidator(unique)]


class StrictContract(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
