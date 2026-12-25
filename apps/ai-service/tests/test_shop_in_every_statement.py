import re
from collections.abc import Iterator

import pytest
from sqlalchemy.sql.elements import TextClause

from app.infrastructure import postgres_repository

# Tables every shop shares. Any other table must be read together with its shop.
SHARED_TABLES = {"stores", "accounts"}


def statements() -> Iterator[tuple[str, str]]:
    for name, value in vars(postgres_repository).items():
        if isinstance(value, TextClause):
            yield name, value.text


def tables_without_shop(statement: str) -> list[str]:
    # Each half of a union, and each subquery, is a query of its own.
    parts = re.split(r"\bUNION ALL\b|\(\s*(?=SELECT\b)", statement)
    return [
        table
        for part in parts
        for table, alias in re.findall(r"\b(?:FROM|JOIN)\s+([a-z_]+)(?:\s+AS\s+([a-z_]+))?", part)
        if table not in SHARED_TABLES
        and not re.search(
            rf"\b{alias or table}\.store_id\s*=|=\s*{alias or table}\.store_id\b", part
        )
    ]


@pytest.mark.parametrize(("name", "statement"), list(statements()))
def test_every_table_is_read_together_with_its_shop(name: str, statement: str) -> None:
    assert tables_without_shop(statement) == [], name


def test_the_check_notices_a_forgotten_shop() -> None:
    joined = "SELECT 1 FROM orders AS o JOIN order_items AS i ON i.order_id = o.id"
    assert tables_without_shop(f"{joined} WHERE o.store_id = :store_id") == ["order_items"]
    assert tables_without_shop("SELECT 1 FROM orders WHERE id = :id") == ["orders"]
