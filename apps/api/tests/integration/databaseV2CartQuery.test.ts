import crypto from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { QueryTypes, Sequelize } from "sequelize";
import { env } from "../../src/config/env.js";
import { createSalesV2Persistence } from "../../src/database/v2/models.js";
import { runV2Migrations } from "../../src/database/v2/migrate.js";
import { CartQueryV2Service } from "../../src/modules/commerce/application/cart-query-v2.service.js";
import { SequelizeCartQueryV2Repository } from "../../src/modules/commerce/persistence/cart-query-v2.repository.js";
import { SequelizeCartVariantV2Resolver } from "../../src/modules/commerce/persistence/cart-variant-v2.resolver.js";
import { serializeEntityId } from "../../src/shared/contracts/database-scalars.js";
import type { V2AccessContext } from "../../src/modules/identity-access/application/access-context.js";
import { HAPPYSHOP, HAPPYSHOP_PROFILE } from "./support/happyshop.js";
import { giveSizes } from "./support/sizeOption.js";

/** Fixtures without a shop land in happyshop, the first shop of every database. */
const happyshop = { storeId: "1" };

const runDatabaseV2Tests = process.env.RUN_DATABASE_V2_TESTS === "true";

describe.skipIf(!runDatabaseV2Tests)("Database V2 own-cart read on PostgreSQL", () => {
    let sequelize: Sequelize;

    beforeAll(async () => {
        if (!env.V2_MIGRATIONS_TARGET_DATABASE?.endsWith("_test")) {
            throw new Error("Database V2 tests require an explicit _test database.");
        }
        await runV2Migrations("up");
        sequelize = new Sequelize(env.V2_MIGRATIONS_TARGET_DATABASE, env.DATABASE_USER, env.DATABASE_PASSWORD, {
            host: env.DATABASE_HOST,
            port: env.DATABASE_PORT,
            dialect: "postgres",
            logging: false,
        });
        await sequelize.authenticate();
    });

    afterAll(async () => {
        await sequelize?.close();
    });

    it("isolates customer carts and exposes catalog status without claiming stock availability", async () => {
        const suffix = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
        const ownerName = `Cart owner ${suffix}`;
        const otherName = `Other cart owner ${suffix}`;
        await sequelize.query(
            `INSERT INTO customers (store_id, account_id, full_name, phone, status, loyalty_points, created_at, updated_at) VALUES (${HAPPYSHOP}, NULL, ?, NULL, 'active', 0, statement_timestamp(), statement_timestamp()), (${HAPPYSHOP}, NULL, ?, NULL, 'active', 0, statement_timestamp(), statement_timestamp())`,
            { replacements: [ownerName, otherName], type: QueryTypes.INSERT },
        );
        const customers = await sequelize.query<{ id: string; fullName: string }>(
            "SELECT id, full_name AS \"fullName\" FROM customers WHERE full_name IN (?, ?)",
            { replacements: [ownerName, otherName], type: QueryTypes.SELECT },
        );
        const ownerId = customers.find((customer) => customer.fullName === ownerName)!.id;
        const otherId = customers.find((customer) => customer.fullName === otherName)!.id;
        await sequelize.query(
            `INSERT INTO categories (store_id, catalog_profile_id, parent_id, code, name, slug, description, created_at, updated_at) VALUES (${HAPPYSHOP}, ${HAPPYSHOP_PROFILE}, NULL, ?, 'Cart test', ?, NULL, statement_timestamp(), statement_timestamp())`,
            { replacements: [`CART_${suffix.toUpperCase()}`, `cart-${suffix}`], type: QueryTypes.INSERT },
        );
        const category = await sequelize.query<{ id: string }>(
            "SELECT id FROM categories WHERE code = ?",
            { replacements: [`CART_${suffix.toUpperCase()}`], type: QueryTypes.SELECT },
        );
        await sequelize.query(
            `INSERT INTO products (store_id, category_id, name, slug, description, base_price, images, status, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, 'Cart test product', ?, NULL, '1299000.0000', ?, 'active', statement_timestamp(), statement_timestamp())`,
            { replacements: [category[0]!.id, `cart-product-${suffix}`, JSON.stringify([
                { url: "https://example.com/cart.jpg", secret: "hidden" },
                { url: "javascript:alert(1)" },
            ])], type: QueryTypes.INSERT },
        );
        const product = await sequelize.query<{ id: string }>(
            "SELECT id FROM products WHERE slug = ?",
            { replacements: [`cart-product-${suffix}`], type: QueryTypes.SELECT },
        );
        await sequelize.query(
            "INSERT INTO sizes (name, created_at, updated_at) VALUES (?, statement_timestamp(), statement_timestamp()), (?, statement_timestamp(), statement_timestamp())",
            { replacements: [`Cart active ${suffix}`, `Cart inactive ${suffix}`], type: QueryTypes.INSERT },
        );
        const sizes = await sequelize.query<{ id: string; name: string }>(
            "SELECT id, name FROM sizes WHERE name IN (?, ?)",
            { replacements: [`Cart active ${suffix}`, `Cart inactive ${suffix}`], type: QueryTypes.SELECT },
        );
        const activeSizeId = sizes.find((size) => size.name === `Cart active ${suffix}`)!.id;
        const inactiveSizeId = sizes.find((size) => size.name === `Cart inactive ${suffix}`)!.id;
        await sequelize.query(
            `INSERT INTO product_variants (store_id, product_id, option_key, sku, status, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, ?, ?, 'active', statement_timestamp(), statement_timestamp()), (${HAPPYSHOP}, ?, ?, ?, 'inactive', statement_timestamp(), statement_timestamp())`,
            {
                replacements: [product[0]!.id, activeSizeId, `CART-A-${suffix.toUpperCase()}`, product[0]!.id, inactiveSizeId, `CART-I-${suffix.toUpperCase()}`],
                type: QueryTypes.INSERT,
            },
        );
        const variants = await sequelize.query<{ id: string; sku: string }>(
            "SELECT id, sku FROM product_variants WHERE sku IN (?, ?)",
            { replacements: [`CART-A-${suffix.toUpperCase()}`, `CART-I-${suffix.toUpperCase()}`], type: QueryTypes.SELECT },
        );
        const activeVariantId = variants.find((variant) => variant.sku.startsWith("CART-A"))!.id;
        const inactiveVariantId = variants.find((variant) => variant.sku.startsWith("CART-I"))!.id;
        await giveSizes(sequelize, happyshop.storeId, product[0]!.id,
            { [activeVariantId]: `Cart active ${suffix}`, [inactiveVariantId]: `Cart inactive ${suffix}` });
        await sequelize.query("UPDATE product_variants SET price_override = 1350000 WHERE id = ?", { replacements: [inactiveVariantId] });
        await sequelize.query(
            `INSERT INTO carts (store_id, customer_id, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, statement_timestamp(), statement_timestamp()), (${HAPPYSHOP}, ?, statement_timestamp(), statement_timestamp())`,
            { replacements: [ownerId, otherId], type: QueryTypes.INSERT },
        );
        const carts = await sequelize.query<{ id: string; customerId: string }>(
            "SELECT id, customer_id AS \"customerId\" FROM carts WHERE customer_id IN (?, ?)",
            { replacements: [ownerId, otherId], type: QueryTypes.SELECT },
        );
        const ownerCartId = carts.find((cart) => cart.customerId === ownerId)!.id;
        const otherCartId = carts.find((cart) => cart.customerId === otherId)!.id;
        await sequelize.query(
            `INSERT INTO cart_items (store_id, cart_id, product_variant_id, quantity, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, ?, 2, statement_timestamp(), statement_timestamp()), (${HAPPYSHOP}, ?, ?, 1, statement_timestamp(), statement_timestamp()), (${HAPPYSHOP}, ?, ?, 9, statement_timestamp(), statement_timestamp())`,
            { replacements: [ownerCartId, activeVariantId, ownerCartId, inactiveVariantId, otherCartId, activeVariantId], type: QueryTypes.INSERT },
        );

        const context: V2AccessContext = { accountId: "1", storeId: "1", customerId: ownerId, employeeId: null, grants: [] };
        const service = new CartQueryV2Service({
            repository: new SequelizeCartQueryV2Repository(createSalesV2Persistence(sequelize)),
        });
        const result = await service.getOwnCart(context);

        expect(result).toMatchObject({ kind: "cart", page: { totalItems: 2, limit: 20 } });
        if (result.kind !== "cart") return;
        expect(result.page.items).toEqual(expect.arrayContaining([
            expect.objectContaining({ productVariantId: activeVariantId, quantity: 2, catalogActive: true,
                sizeId: activeSizeId, sizeName: `Cart active ${suffix}`,
                unitPrice: "1299000.0000", images: [{ url: "https://example.com/cart.jpg" }] }),
            expect.objectContaining({ productVariantId: inactiveVariantId, quantity: 1, catalogActive: false,
                unitPrice: "1350000.0000" }),
        ]));
        expect(result.page.items.some((item) => item.quantity === 9)).toBe(false);

        const resolver = new SequelizeCartVariantV2Resolver(createSalesV2Persistence(sequelize));
        await expect(resolver.findActiveId(happyshop, serializeEntityId(product[0]!.id), serializeEntityId(activeSizeId)))
            .resolves.toBe(activeVariantId);
        await expect(resolver.findActiveId(happyshop, serializeEntityId(product[0]!.id), serializeEntityId(inactiveSizeId)))
            .resolves.toBeNull();
    });
});
