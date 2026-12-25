"""One customer buys in two real shops. Each shop must see only its own products and behaviour."""

import os
from collections.abc import AsyncIterator
from dataclasses import dataclass
from uuid import uuid4

import pytest
import pytest_asyncio
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from app.core.config import Settings
from app.infrastructure.postgres_repository import PostgresProductRepository

NOW = "statement_timestamp(), statement_timestamp()"


@dataclass(frozen=True)
class Shop:
    store_id: int
    product_id: int
    name: str


@dataclass(frozen=True)
class World:
    repository: PostgresProductRepository
    account_id: int
    shops: tuple[Shop, Shop]


async def insert(connection: AsyncConnection, statement: str, **values: object) -> int:
    result = await connection.execute(text(f"{statement} RETURNING id"), values)
    return int(result.scalar_one())


async def open_shop(connection: AsyncConnection, account_id: int, size_id: int) -> Shop:
    """The codes repeat in both shops. The customer viewed, liked, carted and bought the product."""
    token = uuid4().hex
    store = await insert(
        connection,
        f"""INSERT INTO stores (owner_account_id, industry_profile_id, slug, name, creation_key,
                creation_hash, created_at, updated_at)
            VALUES (:owner, (SELECT min(id) FROM industry_profiles), :slug, :name, :slug,
                repeat('0', 64), {NOW})""",
        owner=account_id,
        slug=f"ai-{token}",
        name=f"Shop {token}",
    )
    branch = await insert(
        connection,
        f"""INSERT INTO branches (store_id, code, name, address, type, created_at, updated_at)
            VALUES (:store, 'QUAY', 'Quầy', '1 Lê Lợi', 'branch', {NOW})""",
        store=store,
    )
    category = await insert(
        connection,
        f"""INSERT INTO categories (store_id, catalog_profile_id, code, name, slug,
                created_at, updated_at)
            VALUES (:store, (SELECT industry_profile_id FROM stores WHERE id = :store),
                'AO', 'Áo', 'ao', {NOW})""",
        store=store,
    )
    product = await insert(
        connection,
        f"""INSERT INTO products (store_id, category_id, name, slug, base_price, status,
                created_at, updated_at)
            VALUES (:store, :category, 'Áo thun', 'ao-thun', 100, 'active', {NOW})""",
        store=store,
        category=category,
    )
    variant = await insert(
        connection,
        f"""INSERT INTO product_variants (store_id, product_id, size_id, sku, status,
                created_at, updated_at)
            VALUES (:store, :product, :size, :sku, 'active', {NOW})""",
        store=store,
        product=product,
        size=size_id,
        sku=f"AO-{token}",
    )
    customer = await insert(
        connection,
        f"""INSERT INTO customers (store_id, account_id, status, created_at, updated_at)
            VALUES (:store, :account, 'active', {NOW})""",
        store=store,
        account=account_id,
    )
    await insert(
        connection,
        """INSERT INTO customer_product_stats (store_id, customer_id, product_id, view_count,
                is_liked, updated_at)
            VALUES (:store, :customer, :product, 2, TRUE, statement_timestamp())""",
        store=store,
        customer=customer,
        product=product,
    )
    cart = await insert(
        connection,
        f"""INSERT INTO carts (store_id, customer_id, created_at, updated_at)
            VALUES (:store, :customer, {NOW})""",
        store=store,
        customer=customer,
    )
    await insert(
        connection,
        f"""INSERT INTO cart_items (store_id, cart_id, product_variant_id, quantity,
                created_at, updated_at)
            VALUES (:store, :cart, :variant, 1, {NOW})""",
        store=store,
        cart=cart,
        variant=variant,
    )
    order = await insert(
        connection,
        f"""INSERT INTO orders (store_id, code, checkout_key, customer_id, fulfillment_branch_id,
                channel, fulfillment_type, status, subtotal_amount, total_amount, placed_at,
                created_at, updated_at)
            VALUES (:store, 'DH1', 'key-1', :customer, :branch, 'online', 'store_pickup',
                'confirmed', 100, 100, statement_timestamp(), {NOW})""",
        store=store,
        customer=customer,
        branch=branch,
    )
    await insert(
        connection,
        """INSERT INTO order_items (store_id, order_id, product_id, product_variant_id,
                product_name_snapshot, size_name_snapshot, sku_snapshot, quantity, unit_price,
                line_total, created_at)
            VALUES (:store, :order, :product, :variant, 'Áo thun', 'M', 'AO', 1, 100, 100,
                statement_timestamp())""",
        store=store,
        order=order,
        product=product,
        variant=variant,
    )
    return Shop(store, product, f"Shop {token}")


@pytest_asyncio.fixture
async def world() -> AsyncIterator[World]:
    if os.getenv("RUN_DATABASE_V2_TESTS") != "true":
        pytest.skip("Set RUN_DATABASE_V2_TESTS=true to run PostgreSQL V2 integration tests.")
    settings = Settings()
    if not settings.database_name.endswith("_test"):
        raise RuntimeError("AI PostgreSQL integration tests require an explicit _test database.")
    repository = PostgresProductRepository(settings.database_url)
    async with repository._engine.begin() as connection:
        account = await insert(
            connection,
            f"""INSERT INTO accounts (email, status, created_at, updated_at)
                VALUES (:email, 'active', {NOW})""",
            email=f"{uuid4().hex}@example.test",
        )
        size = await insert(
            connection,
            f"INSERT INTO sizes (name, created_at, updated_at) VALUES (:name, {NOW})",
            name=f"size-{uuid4().hex}",
        )
        first = await open_shop(connection, account, size)
        second = await open_shop(connection, account, size)
    yield World(repository, account, (first, second))
    await repository.close()


@pytest.mark.asyncio
async def test_a_shop_lists_and_finds_only_its_own_products(world: World) -> None:
    first, second = world.shops
    for shop, other in ((first, second), (second, first)):
        products = await world.repository.list_products(shop.store_id)
        assert [product.id for product in products] == [shop.product_id]
        found = await world.repository.find_product_by_id(shop.store_id, shop.product_id)
        assert found is not None and found.id == shop.product_id
        assert await world.repository.find_product_by_id(shop.store_id, other.product_id) is None
        assert await world.repository.find_store_name(shop.store_id) == shop.name
    assert await world.repository.find_store_name(2**62) is None


@pytest.mark.asyncio
async def test_behaviour_in_one_shop_does_not_reach_the_other(world: World) -> None:
    for shop in world.shops:
        signals = await world.repository.get_user_signals(shop.store_id, world.account_id)
        # 2 views, a like, a cart line and a confirmed order: 2 + 5 + 10 + 15.
        assert [(signal.product_id, signal.score) for signal in signals] == [(shop.product_id, 32)]


@pytest.mark.asyncio
async def test_a_full_sync_visits_every_shop(world: World) -> None:
    store_ids = await world.repository.list_store_ids()
    assert {shop.store_id for shop in world.shops} <= set(store_ids)
    assert len(store_ids) == len(set(store_ids))
