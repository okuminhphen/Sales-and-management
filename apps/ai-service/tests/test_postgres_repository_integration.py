import os
from uuid import uuid4

import pytest
from sqlalchemy import text

from app.core.config import Settings
from app.infrastructure.postgres_repository import PostgresProductRepository


async def happyshop_id(repository: PostgresProductRepository) -> int:
    async with repository._engine.connect() as connection:
        found = await connection.execute(text("SELECT id FROM stores WHERE slug = 'happyshop'"))
        return int(found.scalar_one())


@pytest.mark.asyncio
async def test_v2_catalog_repository_reads_only_active_products_with_an_active_variant() -> None:
    if os.getenv("RUN_DATABASE_V2_TESTS") != "true":
        pytest.skip("Set RUN_DATABASE_V2_TESTS=true to run PostgreSQL V2 integration tests.")

    settings = Settings()
    if not settings.database_name.endswith("_test"):
        raise RuntimeError("AI PostgreSQL integration tests require an explicit _test database.")

    token = uuid4().hex
    repository = PostgresProductRepository(settings.database_url)
    category_code = f"AI-{token[:20]}".upper()
    category_slug = f"ai-{token}"
    size_name = f"ai-size-{token}"
    product_slug_prefix = f"ai-product-{token}"

    try:
        async with repository._engine.begin() as connection:
            await connection.execute(
                text(
                    """
                    INSERT INTO categories (store_id, catalog_profile_id, code, name, slug,
                                            created_at, updated_at)
                    VALUES ((SELECT id FROM stores WHERE slug = 'happyshop'),
                            (SELECT industry_profile_id FROM stores WHERE slug = 'happyshop'),
                            :code, 'AI catalog test', :slug,
                            statement_timestamp(), statement_timestamp())
                    """
                ),
                {"code": category_code, "slug": category_slug},
            )
            category_id = int(
                (
                    await connection.execute(
                        text("SELECT id FROM categories WHERE code = :code"),
                        {"code": category_code},
                    )
                ).scalar_one()
            )
            await connection.execute(
                text(
                    """
                    INSERT INTO sizes (name, created_at, updated_at)
                    VALUES (:name, statement_timestamp(), statement_timestamp())
                    """
                ),
                {"name": size_name},
            )
            size_id = int(
                (
                    await connection.execute(
                        text("SELECT id FROM sizes WHERE name = :name"), {"name": size_name}
                    )
                ).scalar_one()
            )

            async def insert_product(status: str, suffix: str) -> int:
                await connection.execute(
                    text(
                        """
                        INSERT INTO products
                        (store_id, category_id, name, slug, description, base_price, images,
                         status, created_at, updated_at)
                        VALUES ((SELECT id FROM stores WHERE slug = 'happyshop'),
                                :category_id, :name, :slug, 'V2 catalog', '199000.0000',
                                jsonb_build_array(jsonb_build_object('url', 'https://cdn.example.com/product.jpg')),
                                :status, statement_timestamp(), statement_timestamp())
                        """
                    ),
                    {
                        "category_id": category_id,
                        "name": f"AI product {suffix}",
                        "slug": f"{product_slug_prefix}-{suffix}",
                        "status": status,
                    },
                )
                return int(
                    (
                        await connection.execute(
                            text("SELECT id FROM products WHERE slug = :slug"),
                            {"slug": f"{product_slug_prefix}-{suffix}"},
                        )
                    ).scalar_one()
                )

            sellable_id = await insert_product("active", "sellable")
            inactive_product_id = await insert_product("inactive", "inactive-product")
            inactive_variant_product_id = await insert_product("active", "inactive-variant")
            for product_id, status, suffix in (
                (sellable_id, "active", "sellable"),
                (inactive_product_id, "active", "inactive-product"),
                (inactive_variant_product_id, "inactive", "inactive-variant"),
            ):
                await connection.execute(
                    text(
                        """
                        INSERT INTO product_variants
                        (store_id, product_id, size_id, sku, status, created_at, updated_at)
                        VALUES ((SELECT id FROM stores WHERE slug = 'happyshop'),
                                :product_id, :size_id, :sku, :status,
                                statement_timestamp(), statement_timestamp())
                        """
                    ),
                    {
                        "product_id": product_id,
                        "size_id": size_id,
                        "sku": f"AI-{token}-{suffix}",
                        "status": status,
                    },
                )

        store_id = await happyshop_id(repository)
        products = await repository.list_products(store_id)
        sellable = await repository.find_product_by_id(store_id, sellable_id)
        inactive_product = await repository.find_product_by_id(store_id, inactive_product_id)
        inactive_variant = await repository.find_product_by_id(
            store_id, inactive_variant_product_id
        )

        found = [product for product in products if product.id in {
            sellable_id,
            inactive_product_id,
            inactive_variant_product_id,
        }]
        assert [product.id for product in found] == [sellable_id]
        assert sellable is not None
        assert sellable.images == ["https://cdn.example.com/product.jpg"]
        assert inactive_product is None
        assert inactive_variant is None
    finally:
        async with repository._engine.begin() as connection:
            await connection.execute(
                text("DELETE FROM product_variants WHERE sku LIKE :sku_prefix"),
                {"sku_prefix": f"AI-{token}-%"},
            )
            await connection.execute(
                text("DELETE FROM products WHERE slug LIKE :slug_prefix"),
                {"slug_prefix": f"{product_slug_prefix}-%"},
            )
            await connection.execute(
                text("DELETE FROM sizes WHERE name = :name"), {"name": size_name}
            )
            await connection.execute(
                text("DELETE FROM categories WHERE code = :code"), {"code": category_code}
            )
        await repository.close()


@pytest.mark.asyncio
async def test_v2_personalization_repository_maps_account_to_customer_stats() -> None:
    if os.getenv("RUN_DATABASE_V2_TESTS") != "true":
        pytest.skip("Set RUN_DATABASE_V2_TESTS=true to run PostgreSQL V2 integration tests.")

    settings = Settings()
    if not settings.database_name.endswith("_test"):
        raise RuntimeError("AI PostgreSQL integration tests require an explicit _test database.")

    token = uuid4().hex
    repository = PostgresProductRepository(settings.database_url)
    email = f"ai-personalization-{token}@example.invalid"
    category_code = f"AP-{token[:20]}".upper()
    category_slug = f"ai-personalization-{token}"
    product_slug = f"ai-personalization-product-{token}"

    try:
        async with repository._engine.begin() as connection:
            await connection.execute(
                text(
                    """
                    INSERT INTO accounts (email, status, created_at, updated_at)
                    VALUES (:email, 'active', statement_timestamp(), statement_timestamp())
                    """
                ),
                {"email": email},
            )
            account_id = int(
                (
                    await connection.execute(
                        text("SELECT id FROM accounts WHERE email = :email"), {"email": email}
                    )
                ).scalar_one()
            )
            await connection.execute(
                text(
                    """
                    INSERT INTO customers (store_id, account_id, status, created_at, updated_at)
                    VALUES ((SELECT id FROM stores WHERE slug = 'happyshop'),
                            :account_id, 'active', statement_timestamp(), statement_timestamp())
                    """
                ),
                {"account_id": account_id},
            )
            customer_id = int(
                (
                    await connection.execute(
                        text("SELECT id FROM customers WHERE account_id = :account_id"),
                        {"account_id": account_id},
                    )
                ).scalar_one()
            )
            await connection.execute(
                text(
                    """
                    INSERT INTO categories (store_id, catalog_profile_id, code, name, slug,
                                            created_at, updated_at)
                    VALUES ((SELECT id FROM stores WHERE slug = 'happyshop'),
                            (SELECT industry_profile_id FROM stores WHERE slug = 'happyshop'),
                            :code, 'AI personalization', :slug,
                            statement_timestamp(), statement_timestamp())
                    """
                ),
                {"code": category_code, "slug": category_slug},
            )
            category_id = int(
                (
                    await connection.execute(
                        text("SELECT id FROM categories WHERE code = :code"),
                        {"code": category_code},
                    )
                ).scalar_one()
            )
            await connection.execute(
                text(
                    """
                    INSERT INTO products
                    (store_id, category_id, name, slug, base_price, status, created_at, updated_at)
                    VALUES ((SELECT id FROM stores WHERE slug = 'happyshop'),
                            :category_id, 'AI personalization product', :slug, '100.0000',
                            'active', statement_timestamp(), statement_timestamp())
                    """
                ),
                {"category_id": category_id, "slug": product_slug},
            )
            product_id = int(
                (
                    await connection.execute(
                        text("SELECT id FROM products WHERE slug = :slug"), {"slug": product_slug}
                    )
                ).scalar_one()
            )
            await connection.execute(
                text(
                    """
                    INSERT INTO customer_product_stats
                    (store_id, customer_id, product_id, view_count, is_liked, updated_at)
                    VALUES ((SELECT id FROM stores WHERE slug = 'happyshop'),
                            :customer_id, :product_id, 2, TRUE, statement_timestamp())
                    """
                ),
                {"customer_id": customer_id, "product_id": product_id},
            )

        signals = await repository.get_user_signals(
            await happyshop_id(repository), account_id
        )

        assert [(signal.product_id, signal.score) for signal in signals] == [(product_id, 7.0)]
    finally:
        async with repository._engine.begin() as connection:
            await connection.execute(
                text(
                    """
                    DELETE FROM customer_product_stats AS stats
                    USING customers AS customer, accounts AS account
                    WHERE customer.id = stats.customer_id
                      AND account.id = customer.account_id
                      AND account.email = :email
                    """
                ),
                {"email": email},
            )
            await connection.execute(
                text("DELETE FROM products WHERE slug = :slug"), {"slug": product_slug}
            )
            await connection.execute(
                text("DELETE FROM categories WHERE code = :code"), {"code": category_code}
            )
            await connection.execute(
                text(
                    "DELETE FROM customers "
                    "WHERE account_id IN (SELECT id FROM accounts WHERE email = :email)"
                ),
                {"email": email},
            )
            await connection.execute(
                text("DELETE FROM accounts WHERE email = :email"), {"email": email}
            )
        await repository.close()
