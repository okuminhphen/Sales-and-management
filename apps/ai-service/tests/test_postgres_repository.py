from collections.abc import Mapping
from decimal import Decimal
from typing import Any

import pytest
from sqlalchemy.sql.elements import TextClause

from app.infrastructure.postgres_repository import (
    FIND_ACTIVE_SELLABLE_PRODUCT_SQL,
    LIST_ACTIVE_SELLABLE_PRODUCTS_SQL,
    V2_USER_SIGNALS_SQL,
    PostgresProductRepository,
)


class StubPostgresProductRepository(PostgresProductRepository):
    def __init__(
        self,
        rows: list[Mapping[str, Any]],
        signal_rows: list[Mapping[str, Any]] | None = None,
    ) -> None:
        self.rows = rows
        self.signal_rows = signal_rows or []
        self.calls: list[tuple[str, dict[str, object] | None]] = []

    async def _fetch_rows(
        self, statement: TextClause, parameters: dict[str, object] | None = None
    ) -> list[Mapping[str, Any]]:
        self.calls.append((str(statement), parameters))
        return self.signal_rows if statement is V2_USER_SIGNALS_SQL else self.rows


def test_v2_catalog_queries_only_select_active_sellable_catalog() -> None:
    list_query = str(LIST_ACTIVE_SELLABLE_PRODUCTS_SQL)
    find_query = str(FIND_ACTIVE_SELLABLE_PRODUCT_SQL)

    for query in (list_query, find_query):
        assert "FROM products AS p" in query
        assert "JOIN categories AS c" in query
        assert "FROM product_variants AS pv" in query
        assert "p.status = 'active'" in query
        assert "pv.status = 'active'" in query
        assert "Product AS" not in query
        assert "ProductSize" not in query

    assert "p.id = :product_id" in find_query
    assert "LIMIT 1" in find_query


@pytest.mark.asyncio
async def test_v2_catalog_repository_maps_safe_public_images_and_queries_one_product() -> None:
    repository = StubPostgresProductRepository(
        [
            {
                "id": 42,
                "name": "Váy dự tiệc",
                "description": None,
                "price": "1250000.0000",
                "images": '[{"url":"https://cdn.example.com/dress.jpg","publicId":"private"},'
                '"javascript:alert(1)",{"url":"/not-public.jpg"}]',
                "category_name": "Váy",
            }
        ]
    )

    product = await repository.find_product_by_id(3, 42)

    assert product is not None
    assert product.id == 42
    assert product.description == ""
    assert product.price == Decimal("1250000.0000")
    assert product.images == ["https://cdn.example.com/dress.jpg"]
    assert repository.calls == [
        (str(FIND_ACTIVE_SELLABLE_PRODUCT_SQL), {"store_id": 3, "product_id": 42})
    ]


@pytest.mark.asyncio
async def test_v2_catalog_repository_returns_none_when_product_is_not_sellable() -> None:
    repository = StubPostgresProductRepository([])

    product = await repository.find_product_by_id(3, 7)

    assert product is None


def test_v2_personalization_query_uses_active_customer_behavior_read_models() -> None:
    query = str(V2_USER_SIGNALS_SQL)

    for table in (
        "accounts AS a",
        "customers AS c",
        "customer_product_stats AS stats",
        "carts AS cart",
        "cart_items AS item",
        "product_variants AS variant",
        "orders AS o",
        "order_items AS item",
    ):
        assert table in query
    assert "a.id = :account_id" in query
    assert "a.status = 'active'" in query
    assert "c.status = 'active'" in query
    assert "o.status IN ('confirmed', 'completed')" in query
    for legacy_table in ("UserBehavior", "CartProductSize", "OrdersDetails", "ProductSize"):
        assert legacy_table not in query


def test_order_signals_name_the_shop_so_they_read_the_order_index_of_the_customer() -> None:
    # That index starts with store_id. Without it PostgreSQL reads the orders of every shop.
    join = "JOIN orders AS o ON o.store_id = c.store_id AND o.customer_id = c.id"
    assert join in str(V2_USER_SIGNALS_SQL)


@pytest.mark.asyncio
async def test_v2_personalization_repository_maps_v2_signal_rows_for_the_account() -> None:
    repository = StubPostgresProductRepository(
        [],
        signal_rows=[
            {"product_id": 5, "score": "7"},
            {"product_id": 9, "score": 15},
        ],
    )

    signals = await repository.get_user_signals(3, 99)

    assert [(signal.product_id, signal.score) for signal in signals] == [(5, 7.0), (9, 15.0)]
    assert repository.calls == [(str(V2_USER_SIGNALS_SQL), {"store_id": 3, "account_id": 99})]
