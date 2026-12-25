import json
from collections.abc import Mapping
from decimal import Decimal
from typing import Any, cast
from urllib.parse import urlparse

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine
from sqlalchemy.sql.elements import TextClause

from app.domain.models import Product, UserSignal

_ACTIVE_SELLABLE_PRODUCT_SELECT = """
    SELECT p.id, p.name, p.description, p.base_price AS price, p.images,
           c.name AS category_name
    FROM products AS p
    JOIN categories AS c ON c.store_id = p.store_id AND c.id = p.category_id
    WHERE p.store_id = :store_id
      AND p.status = 'active'
      AND EXISTS (
          SELECT 1
          FROM product_variants AS pv
          WHERE pv.store_id = p.store_id
            AND pv.product_id = p.id
            AND pv.status = 'active'
      )
"""

LIST_ACTIVE_SELLABLE_PRODUCTS_SQL = text(
    f"{_ACTIVE_SELLABLE_PRODUCT_SELECT}\nORDER BY p.id ASC"
)

FIND_ACTIVE_SELLABLE_PRODUCT_SQL = text(
    f"{_ACTIVE_SELLABLE_PRODUCT_SELECT}\n  AND p.id = :product_id\nLIMIT 1"
)

LIST_STORE_IDS_SQL = text("SELECT id FROM stores ORDER BY id ASC")

FIND_STORE_NAME_SQL = text("SELECT name FROM stores WHERE id = :store_id")

# Every table names the shop, so each one is read through the key that starts with it.
V2_USER_SIGNALS_SQL = text(
    """
    SELECT product_id, SUM(score) AS score
    FROM (
        SELECT stats.product_id,
               (stats.view_count + CASE WHEN stats.is_liked THEN 5 ELSE 0 END) AS score
        FROM accounts AS a
        JOIN customers AS c ON c.account_id = a.id
        JOIN customer_product_stats AS stats
          ON stats.store_id = c.store_id AND stats.customer_id = c.id
        WHERE a.id = :account_id
          AND c.store_id = :store_id
          AND a.status = 'active'
          AND c.status = 'active'
        UNION ALL
        SELECT variant.product_id, 10 AS score
        FROM accounts AS a
        JOIN customers AS c ON c.account_id = a.id
        JOIN carts AS cart ON cart.store_id = c.store_id AND cart.customer_id = c.id
        JOIN cart_items AS item ON item.store_id = cart.store_id AND item.cart_id = cart.id
        JOIN product_variants AS variant
          ON variant.store_id = item.store_id AND variant.id = item.product_variant_id
        WHERE a.id = :account_id
          AND c.store_id = :store_id
          AND a.status = 'active'
          AND c.status = 'active'
        UNION ALL
        SELECT item.product_id, 15 AS score
        FROM accounts AS a
        JOIN customers AS c ON c.account_id = a.id
        JOIN orders AS o ON o.store_id = c.store_id AND o.customer_id = c.id
        JOIN order_items AS item ON item.store_id = o.store_id AND item.order_id = o.id
        WHERE a.id = :account_id
          AND c.store_id = :store_id
          AND a.status = 'active'
          AND c.status = 'active'
          AND o.status IN ('confirmed', 'completed')
          AND item.product_id IS NOT NULL
    ) AS signals
    GROUP BY product_id
    """
)


class PostgresProductRepository:
    def __init__(self, database_url: str) -> None:
        self._engine: AsyncEngine = create_async_engine(
            database_url,
            pool_pre_ping=True,
            pool_recycle=1_800,
        )

    async def list_store_ids(self) -> list[int]:
        return [int(row["id"]) for row in await self._fetch_rows(LIST_STORE_IDS_SQL)]

    async def find_store_name(self, store_id: int) -> str | None:
        rows = await self._fetch_rows(FIND_STORE_NAME_SQL, {"store_id": store_id})
        return str(rows[0]["name"]) if rows else None

    async def list_products(self, store_id: int) -> list[Product]:
        rows = await self._fetch_rows(LIST_ACTIVE_SELLABLE_PRODUCTS_SQL, {"store_id": store_id})
        return [self._to_product(row) for row in rows]

    async def find_product_by_id(self, store_id: int, product_id: int) -> Product | None:
        rows = await self._fetch_rows(
            FIND_ACTIVE_SELLABLE_PRODUCT_SQL, {"store_id": store_id, "product_id": product_id}
        )
        return self._to_product(rows[0]) if rows else None

    async def get_user_signals(self, store_id: int, account_id: int) -> list[UserSignal]:
        rows = await self._fetch_rows(
            V2_USER_SIGNALS_SQL, {"store_id": store_id, "account_id": account_id}
        )
        return [
            UserSignal(product_id=int(row["product_id"]), score=float(row["score"])) for row in rows
        ]

    async def close(self) -> None:
        await self._engine.dispose()

    async def _fetch_rows(
        self, statement: TextClause, parameters: dict[str, object] | None = None
    ) -> list[Mapping[str, Any]]:
        async with self._engine.connect() as connection:
            result = await connection.execute(statement, parameters or {})
            # Every selected column is explicitly aliased/named in this adapter.
            return cast(list[Mapping[str, Any]], list(result.mappings().all()))

    @staticmethod
    def _to_product(row: Mapping[str, Any]) -> Product:
        return Product(
            id=int(row["id"]),
            name=str(row["name"] or ""),
            description=str(row["description"] or ""),
            price=Decimal(str(row["price"] or 0)),
            images=PostgresProductRepository._public_image_urls(row["images"]),
            category_name=str(row["category_name"] or ""),
        )

    @staticmethod
    def _public_image_urls(value: Any) -> list[str]:
        raw = value
        if isinstance(raw, str):
            try:
                raw = json.loads(raw)
            except json.JSONDecodeError:
                return []
        if not isinstance(raw, list):
            return []

        urls: list[str] = []
        for item in raw:
            url: object | None = item if isinstance(item, str) else None
            if isinstance(item, Mapping):
                url = item.get("url")
            if isinstance(url, str) and PostgresProductRepository._is_public_http_url(url):
                urls.append(url)
        return urls

    @staticmethod
    def _is_public_http_url(value: str) -> bool:
        parsed = urlparse(value)
        return parsed.scheme in {"http", "https"} and bool(parsed.netloc)
