import crypto from "node:crypto";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { QueryTypes, Sequelize } from "sequelize";
import { env } from "../../src/config/env.js";
import { runV2Migrations } from "../../src/database/v2/migrate.js";
import { createSalesV2Persistence } from "../../src/database/v2/models.js";
import { OrderCheckoutV2Service } from "../../src/modules/commerce/application/order-checkout-v2.service.js";
import { createOnlinePickupCheckoutV2Router } from "../../src/modules/commerce/interfaces/http/online-pickup-checkout-v2.routes.js";
import { createOrderLifecycleV2Router } from "../../src/modules/commerce/interfaces/http/order-lifecycle-v2.routes.js";
import { SequelizeOrderCheckoutV2Repository } from "../../src/modules/commerce/persistence/order-checkout-v2.repository.js";
import { OrderConfirmationV2Service } from "../../src/modules/commerce/application/order-confirmation-v2.service.js";
import { SequelizeOrderConfirmationV2Repository } from "../../src/modules/commerce/persistence/order-confirmation-v2.repository.js";
import { OrderCancellationV2Service } from "../../src/modules/commerce/application/order-cancellation-v2.service.js";
import { SequelizeOrderCancellationV2Repository } from "../../src/modules/commerce/persistence/order-cancellation-v2.repository.js";
import { CartMutationV2Service } from "../../src/modules/commerce/application/cart-mutation-v2.service.js";
import { SequelizeCartMutationV2Repository } from "../../src/modules/commerce/persistence/cart-mutation-v2.repository.js";
import { SequelizeInventoryReservationExpiryV2Repository } from "../../src/modules/inventory-transfer/persistence/inventory-reservation-expiry-v2.repository.js";
import { serializeEntityId } from "../../src/shared/contracts/database-scalars.js";
import type { V2AccessContext } from "../../src/modules/identity-access/application/access-context.js";
import type { V2AuthenticatedRequest } from "../../src/modules/identity-access/interfaces/http/v2-auth.middleware.js";
import { HAPPYSHOP, HAPPYSHOP_PROFILE } from "./support/happyshop.js";

/** Fixtures without a shop land in happyshop, the first shop of every database. */
const happyshop = { storeId: "1" };

describe.skipIf(process.env.RUN_DATABASE_V2_TESTS !== "true")("V2 online pickup checkout on PostgreSQL", () => {
    let db: Sequelize;
    let service: OrderCheckoutV2Service;
    let httpApp: express.Express;
    let lifecycleHttpApp: express.Express;
    let confirmation: OrderConfirmationV2Service;
    let cancellation: OrderCancellationV2Service;
    let actor: V2AccessContext;
    let manager: V2AccessContext;
    let branchId: string;
    let variantId: string;
    let voucherCode: string;
    const suffix = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
    const one = async <Row extends object>(sql: string, replacements: unknown[] = []): Promise<Row> => {
        const rows = await db.query<Row>(sql, { replacements, type: QueryTypes.SELECT });
        if (!rows[0]) throw new Error("Missing checkout fixture.");
        return rows[0];
    };

    beforeAll(async () => {
        if (!env.V2_MIGRATIONS_TARGET_DATABASE?.endsWith("_test")) throw new Error("Explicit _test DB required.");
        await runV2Migrations("up");
        db = new Sequelize(env.V2_MIGRATIONS_TARGET_DATABASE, env.DATABASE_USER, env.DATABASE_PASSWORD, {
            host: env.DATABASE_HOST, port: env.DATABASE_PORT, dialect: "postgres", logging: false,
        });
        await db.authenticate();
        service = new OrderCheckoutV2Service({ repository:
            new SequelizeOrderCheckoutV2Repository(createSalesV2Persistence(db)) });
        confirmation = new OrderConfirmationV2Service({ repository:
            new SequelizeOrderConfirmationV2Repository(createSalesV2Persistence(db)) });
        cancellation = new OrderCancellationV2Service({ repository:
            new SequelizeOrderCancellationV2Repository(createSalesV2Persistence(db)) });
        const email = `checkout-${suffix}@example.test`;
        await db.query("INSERT INTO accounts (email, status, created_at, updated_at) VALUES (?, 'active', statement_timestamp(), statement_timestamp())", { replacements: [email] });
        const accountId = (await one<{ id: string }>("SELECT id FROM accounts WHERE email = ?", [email])).id;
        await db.query(`INSERT INTO customers (store_id, account_id, full_name, status, loyalty_points, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, 'Checkout test', 'active', 0, statement_timestamp(), statement_timestamp())`, { replacements: [accountId] });
        const customerId = (await one<{ id: string }>("SELECT id FROM customers WHERE account_id = ?", [accountId])).id;
        actor = { accountId, storeId: "1", customerId, employeeId: null, grants: [] };
        manager = { accountId, storeId: "1", customerId: null, employeeId: null,
            grants: [{ roleCode: "SUPER_ADMIN", scope: { type: "global" }, permissions: ["order.manage.global"] }] };
        httpApp = express();
        httpApp.use(express.json());
        httpApp.use("/api/v1", createOnlinePickupCheckoutV2Router({
            auth: (request, _response, next) => {
                (request as V2AuthenticatedRequest).v2AccessContext = actor;
                next();
            },
            checkout: service,
        }));
        lifecycleHttpApp = express();
        lifecycleHttpApp.use(express.json());
        lifecycleHttpApp.use("/api/v1", createOrderLifecycleV2Router({
            auth: (request, _response, next) => {
                (request as V2AuthenticatedRequest).v2AccessContext = manager;
                next();
            },
            confirmation,
            cancellation,
        }));
        await db.query(`INSERT INTO branches (store_id, code, name, address, type, pickup_enabled, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, 'Checkout branch', 'Test', 'branch', TRUE, statement_timestamp(), statement_timestamp())`, { replacements: [`OC-${suffix.toUpperCase()}`] });
        branchId = (await one<{ id: string }>("SELECT id FROM branches WHERE code = ?", [`OC-${suffix.toUpperCase()}`])).id;
        await db.query(`INSERT INTO categories (store_id, catalog_profile_id, code, name, slug, created_at, updated_at) VALUES (${HAPPYSHOP}, ${HAPPYSHOP_PROFILE}, ?, 'Checkout category', ?, statement_timestamp(), statement_timestamp())`, { replacements: [`OC-${suffix.toUpperCase()}`, `checkout-category-${suffix}`] });
        const categoryId = (await one<{ id: string }>("SELECT id FROM categories WHERE code = ?", [`OC-${suffix.toUpperCase()}`])).id;
        await db.query(`INSERT INTO products (store_id, category_id, name, slug, base_price, status, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, 'Checkout product', ?, '99.5000', 'active', statement_timestamp(), statement_timestamp())`, { replacements: [categoryId, `checkout-product-${suffix}`] });
        const productId = (await one<{ id: string }>("SELECT id FROM products WHERE slug = ?", [`checkout-product-${suffix}`])).id;
        await db.query("INSERT INTO sizes (name, created_at, updated_at) VALUES (?, statement_timestamp(), statement_timestamp())", { replacements: [`OC-${suffix.toUpperCase()}`] });
        const sizeId = (await one<{ id: string }>("SELECT id FROM sizes WHERE name = ?", [`OC-${suffix.toUpperCase()}`])).id;
        await db.query(`INSERT INTO product_variants (store_id, product_id, option_key, sku, status, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, ?, ?, 'active', statement_timestamp(), statement_timestamp())`, { replacements: [productId, sizeId, `OC-${suffix.toUpperCase()}`] });
        variantId = (await one<{ id: string }>("SELECT id FROM product_variants WHERE sku = ?", [`OC-${suffix.toUpperCase()}`])).id;
        await db.query(`INSERT INTO inventories (store_id, branch_id, product_variant_id, stock, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, ?, 2, statement_timestamp(), statement_timestamp())`, { replacements: [branchId, variantId] });
        voucherCode = `OC-${suffix.toUpperCase()}`;
        await db.query(`INSERT INTO vouchers (store_id, code, discount_type, discount_value, min_order_amount,
            applies_to_channel, branch_scope, starts_at, ends_at, status, created_at, updated_at)
            VALUES (${HAPPYSHOP}, ?, 'fixed', '10.0000', '0.0000', 'online', 'all', statement_timestamp() - INTERVAL '1 DAY',
            statement_timestamp() + INTERVAL '1 DAY', 'active', statement_timestamp(), statement_timestamp())`, { replacements: [voucherCode] });
    });
    afterAll(async () => { await db?.close(); });

    it("atomically snapshots price, claims voucher, holds stock and records one outbox event", async () => {
        const input = { checkoutKey: `checkout-${suffix}`, branchId, items: [{ variantId, quantity: 1 }],
            recipientName: "Nguyen A", recipientPhone: "0900000000", voucherCode };
        const first = await service.checkoutOnlinePickup(actor, input);
        expect(first.kind).toBe("created");
        if (first.kind !== "created") throw new Error("Checkout must create an order.");
        expect(await service.checkoutOnlinePickup(actor, input)).toEqual({ kind: "replayed", orderId: first.orderId });
        expect(await service.checkoutOnlinePickup(actor, { ...input, items: [{ variantId, quantity: 2 }] }))
            .toEqual({ kind: "idempotency_conflict" });
        expect(await service.checkoutOnlinePickup(actor, { ...input, checkoutKey: input.checkoutKey.toUpperCase() }))
            .toEqual({ kind: "replayed", orderId: first.orderId });
        const order = await one<{ subtotalAmount: string; discountAmount: string; totalAmount: string }>(
            "SELECT subtotal_amount AS \"subtotalAmount\", discount_amount AS \"discountAmount\", total_amount AS \"totalAmount\" FROM orders WHERE id = ?", [first.orderId]);
        expect(order).toEqual({ subtotalAmount: "100.0000", discountAmount: "10.0000", totalAmount: "90.0000" });
        const item = await one<{ unitPrice: string; discountAmount: string; lineTotal: string }>(
            "SELECT unit_price AS \"unitPrice\", discount_amount AS \"discountAmount\", line_total AS \"lineTotal\" FROM order_items WHERE order_id = ?", [first.orderId]);
        expect(item).toEqual({ unitPrice: "100.0000", discountAmount: "10.0000", lineTotal: "90.0000" });
        expect(Number((await one<{ n: string }>("SELECT COUNT(*) AS n FROM inventory_reservations WHERE order_item_id IN (SELECT id FROM order_items WHERE order_id = ?)", [first.orderId])).n)).toBe(1);
        expect(Number((await one<{ n: string }>("SELECT COUNT(*) AS n FROM voucher_redemptions WHERE order_id = ?", [first.orderId])).n)).toBe(1);
        expect(Number((await one<{ n: string }>("SELECT COUNT(*) AS n FROM outbox_events WHERE aggregate_type = 'order' AND aggregate_id = ?", [first.orderId])).n)).toBe(1);
        const manager: V2AccessContext = { accountId: actor.accountId, storeId: "1", customerId: null, employeeId: null,
            grants: [{ roleCode: "SUPER_ADMIN", scope: { type: "global" }, permissions: ["order.manage.global"] }] };
        expect(await confirmation.confirm(manager, first.orderId)).toEqual({ kind: "payment_not_settled" });
        expect((await one<{ status: string }>("SELECT status FROM orders WHERE id = ?", [first.orderId])).status).toBe("pending");
        await db.query("INSERT INTO payment_methods (code, name, is_active, created_at, updated_at) VALUES (?, 'Test prepaid', TRUE, statement_timestamp(), statement_timestamp())",
            { replacements: [`OC-PAY-${suffix.toUpperCase()}`] });
        const methodId = (await one<{ id: string }>("SELECT id FROM payment_methods WHERE code = ?", [`OC-PAY-${suffix.toUpperCase()}`])).id;
        await db.query(`INSERT INTO payments (store_id, order_id, payment_method_id, provider, merchant_reference, amount,
            status, paid_at, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, ?, 'test', ?, '90.0000', 'completed',
            statement_timestamp(), statement_timestamp(), statement_timestamp())`,
        { replacements: [first.orderId, methodId, `OC-PAY-${suffix.toUpperCase()}`] });
        await db.query(`UPDATE inventory_reservations SET expires_at = statement_timestamp() - INTERVAL '1 SECOND'
            WHERE order_item_id IN (SELECT id FROM order_items WHERE order_id = ?)`,
        { replacements: [first.orderId] });
        expect(await confirmation.confirm(manager, first.orderId)).toEqual({ kind: "confirmed", orderId: first.orderId });
        expect(await confirmation.confirm(manager, first.orderId)).toEqual({ kind: "replayed", orderId: first.orderId });
        expect((await one<{ status: string }>("SELECT status FROM voucher_redemptions WHERE order_id = ?", [first.orderId])).status).toBe("redeemed");
        const hold = await one<{ confirmedAt: Date | null; expiresAt: Date | null }>(
            `SELECT confirmed_at AS "confirmedAt", expires_at AS "expiresAt" FROM inventory_reservations
             WHERE order_item_id IN (SELECT id FROM order_items WHERE order_id = ?)`, [first.orderId]);
        expect(hold.confirmedAt).not.toBeNull();
        expect(hold.expiresAt).toBeNull();
        expect(Number((await one<{ n: string }>("SELECT COUNT(*) AS n FROM outbox_events WHERE aggregate_type = 'order' AND aggregate_id = ?", [first.orderId])).n)).toBe(2);
    });

    it.each([
        ["empty", []],
        ["url", ["https://example.test/image.jpg"]],
        ["assets", [{ url: "https://example.test/image.jpg", publicId: "happyshop/products/test" }]],
        ["multiple", ["https://example.test/one.jpg", "https://example.test/two.jpg"]],
    ])("persists an immutable valid JSON image snapshot for %s catalog images", async (label, images) => {
        const source = await one<{ categoryId: string }>(
            "SELECT p.category_id AS \"categoryId\" FROM product_variants pv JOIN products p ON p.id=pv.product_id WHERE pv.id=?", [variantId]);
        const slug = `image-${label}-${suffix}`;
        await db.query(`INSERT INTO products (store_id, category_id,name,slug,base_price,images,status,created_at,updated_at) VALUES (${HAPPYSHOP}, ?,'Image test',?,'100.0000',?,'active',statement_timestamp(),statement_timestamp())`,
            { replacements: [source.categoryId, slug, JSON.stringify(images)] });
        const product = await one<{ id: string }>("SELECT id FROM products WHERE slug=?", [slug]);
        await db.query(`INSERT INTO product_variants (store_id, product_id,option_key,sku,status,created_at,updated_at) VALUES (${HAPPYSHOP}, ?,?,?,'active',statement_timestamp(),statement_timestamp())`,
            { replacements: [product.id, "default", slug] });
        const variant = await one<{ id: string }>("SELECT id FROM product_variants WHERE sku=?", [slug]);
        await db.query(`INSERT INTO inventories (store_id, branch_id,product_variant_id,stock,created_at,updated_at) VALUES (${HAPPYSHOP}, ?,?,2,statement_timestamp(),statement_timestamp())`, { replacements: [branchId, variant.id] });
        const result = await service.checkoutOnlinePickup(actor, { checkoutKey: slug, branchId,
            items: [{ variantId: variant.id, quantity: 1 }], recipientName: "Image test", recipientPhone: "0900000000", voucherCode: null });
        expect(result.kind).toBe("created");
        if (result.kind !== "created") throw new Error("Image checkout failed.");
        await db.query("UPDATE products SET images='[]' WHERE id=?", { replacements: [product.id] });
        const snapshot = await one<{ json: string }>("SELECT CAST(image_snapshot AS TEXT) AS json FROM order_items WHERE order_id=?", [result.orderId]);
        expect(JSON.parse(snapshot.json)).toEqual(images);
    });

    it("rolls back order, voucher and event when stock is unavailable", async () => {
        const key = `checkout-no-stock-${suffix}`;
        const result = await service.checkoutOnlinePickup(actor, { checkoutKey: key, branchId,
            items: [{ variantId, quantity: 2 }], recipientName: "Nguyen A",
            recipientPhone: "0900000000", voucherCode });
        expect(result).toEqual({ kind: "insufficient_stock" });
        expect(Number((await one<{ n: string }>("SELECT COUNT(*) AS n FROM orders WHERE checkout_key = ?", [key])).n)).toBe(0);
    });

    it("rolls back an earlier item hold when a later checkout item has no available stock", async () => {
        const firstSize = `OC-PARTIAL-A-${suffix.toUpperCase()}`;
        const secondSize = `OC-PARTIAL-B-${suffix.toUpperCase()}`;
        await db.query("INSERT INTO sizes (name, created_at, updated_at) VALUES (?, statement_timestamp(), statement_timestamp()), (?, statement_timestamp(), statement_timestamp())",
            { replacements: [firstSize, secondSize] });
        const firstSizeId = (await one<{ id: string }>("SELECT id FROM sizes WHERE name = ?", [firstSize])).id;
        const secondSizeId = (await one<{ id: string }>("SELECT id FROM sizes WHERE name = ?", [secondSize])).id;
        const productId = (await one<{ id: string }>("SELECT product_id AS id FROM product_variants WHERE id = ?", [variantId])).id;
        const firstSku = `OC-PARTIAL-A-${suffix.toUpperCase()}`;
        const secondSku = `OC-PARTIAL-B-${suffix.toUpperCase()}`;
        await db.query(`INSERT INTO product_variants (store_id, product_id, option_key, sku, status, created_at, updated_at)
            VALUES (${HAPPYSHOP}, ?, ?, ?, 'active', statement_timestamp(), statement_timestamp()),
                   (${HAPPYSHOP}, ?, ?, ?, 'active', statement_timestamp(), statement_timestamp())`, {
            replacements: [productId, firstSizeId, firstSku, productId, secondSizeId, secondSku],
        });
        const firstVariantId = (await one<{ id: string }>("SELECT id FROM product_variants WHERE sku = ?", [firstSku])).id;
        const secondVariantId = (await one<{ id: string }>("SELECT id FROM product_variants WHERE sku = ?", [secondSku])).id;
        await db.query(`INSERT INTO inventories (store_id, branch_id, product_variant_id, stock, created_at, updated_at)
            VALUES (${HAPPYSHOP}, ?, ?, 1, statement_timestamp(), statement_timestamp()),
                   (${HAPPYSHOP}, ?, ?, 0, statement_timestamp(), statement_timestamp())`, {
            replacements: [branchId, firstVariantId, branchId, secondVariantId],
        });
        const key = `checkout-partial-stock-${suffix}`;
        const result = await service.checkoutOnlinePickup(actor, { checkoutKey: key, branchId,
            items: [{ variantId: firstVariantId, quantity: 1 }, { variantId: secondVariantId, quantity: 1 }],
            recipientName: "Nguyen A", recipientPhone: "0900000000", voucherCode });
        expect(result).toEqual({ kind: "insufficient_stock" });
        expect(Number((await one<{ n: string }>("SELECT COUNT(*) AS n FROM orders WHERE checkout_key = ?", [key])).n)).toBe(0);
        expect(Number((await one<{ n: string }>(`SELECT COUNT(*) AS n FROM inventory_reservations r
            JOIN inventories i ON i.id = r.inventory_id WHERE i.product_variant_id IN (?, ?)`,
        [firstVariantId, secondVariantId])).n)).toBe(0);
        expect((await one<{ stock: number }>("SELECT stock FROM inventories WHERE branch_id = ? AND product_variant_id = ?",
            [branchId, firstVariantId])).stock).toBe(1);
    });

    it("consumes only purchased quantities from the buyer cart atomically and only once", async () => {
        const sizeName = `OC-CART-${suffix.toUpperCase()}`;
        await db.query("INSERT INTO sizes (name, created_at, updated_at) VALUES (?, statement_timestamp(), statement_timestamp())", { replacements: [sizeName] });
        const sizeId = (await one<{ id: string }>("SELECT id FROM sizes WHERE name = ?", [sizeName])).id;
        const productId = (await one<{ id: string }>("SELECT product_id AS id FROM product_variants WHERE id = ?", [variantId])).id;
        const sku = `OC-CART-${suffix.toUpperCase()}`;
        await db.query(`INSERT INTO product_variants (store_id, product_id, option_key, sku, status, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, ?, ?, 'active', statement_timestamp(), statement_timestamp())`,
            { replacements: [productId, sizeId, sku] });
        const cartVariantId = (await one<{ id: string }>("SELECT id FROM product_variants WHERE sku = ?", [sku])).id;
        await db.query(`INSERT INTO inventories (store_id, branch_id, product_variant_id, stock, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, ?, 4, statement_timestamp(), statement_timestamp())`,
            { replacements: [branchId, cartVariantId] });
        await db.query(`INSERT INTO carts (store_id, customer_id, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, statement_timestamp(), statement_timestamp())`, { replacements: [actor.customerId] });
        const cartId = (await one<{ id: string }>("SELECT id FROM carts WHERE customer_id = ?", [actor.customerId])).id;
        await db.query(`INSERT INTO cart_items (store_id, cart_id, product_variant_id, quantity, created_at, updated_at)
            VALUES (${HAPPYSHOP}, ?, ?, 3, statement_timestamp(), statement_timestamp()), (${HAPPYSHOP}, ?, ?, 7, statement_timestamp(), statement_timestamp())`,
        { replacements: [cartId, cartVariantId, cartId, variantId] });
        const input = { checkoutKey: `checkout-cart-${suffix}`, branchId,
            items: [{ variantId: cartVariantId, quantity: 2 }], recipientName: "Nguyen A",
            recipientPhone: "0900000000", voucherCode: null };
        const created = await service.checkoutOnlinePickup(actor, input);
        expect(created.kind).toBe("created");
        if (created.kind !== "created") throw new Error("Cart checkout fixture failed.");
        expect((await one<{ quantity: number }>("SELECT quantity FROM cart_items WHERE cart_id = ? AND product_variant_id = ?",
            [cartId, cartVariantId])).quantity).toBe(1);
        expect((await one<{ quantity: number }>("SELECT quantity FROM cart_items WHERE cart_id = ? AND product_variant_id = ?",
            [cartId, variantId])).quantity).toBe(7);
        expect(await service.checkoutOnlinePickup(actor, input)).toEqual({ kind: "replayed", orderId: created.orderId });
        expect((await one<{ quantity: number }>("SELECT quantity FROM cart_items WHERE cart_id = ? AND product_variant_id = ?",
            [cartId, cartVariantId])).quantity).toBe(1);
        const failed = await service.checkoutOnlinePickup(actor, { ...input, checkoutKey: `checkout-cart-fail-${suffix}`,
            items: [{ variantId: cartVariantId, quantity: 3 }] });
        expect(failed).toEqual({ kind: "insufficient_stock" });
        expect((await one<{ quantity: number }>("SELECT quantity FROM cart_items WHERE cart_id = ? AND product_variant_id = ?",
            [cartId, cartVariantId])).quantity).toBe(1);
        const cartMutation = new CartMutationV2Service({ repository:
            new SequelizeCartMutationV2Repository(createSalesV2Persistence(db)) });
        const [add, concurrentCheckout] = await Promise.all([
            cartMutation.add(actor, { productVariantId: cartVariantId, quantity: 1 }),
            service.checkoutOnlinePickup(actor, { ...input, checkoutKey: `checkout-cart-race-${suffix}`,
                items: [{ variantId: cartVariantId, quantity: 1 }] }),
        ]);
        expect(add.kind).toBe("added");
        expect(concurrentCheckout.kind).toBe("created");
        expect((await one<{ quantity: number }>("SELECT quantity FROM cart_items WHERE cart_id = ? AND product_variant_id = ?",
            [cartId, cartVariantId])).quantity).toBe(1);
        const consumeLast = await service.checkoutOnlinePickup(actor, { ...input,
            checkoutKey: `checkout-cart-last-${suffix}`, items: [{ variantId: cartVariantId, quantity: 1 }] });
        expect(consumeLast.kind).toBe("created");
        expect(Number((await one<{ count: string }>("SELECT COUNT(*) AS count FROM cart_items WHERE cart_id = ? AND product_variant_id = ?",
            [cartId, cartVariantId])).count)).toBe(0);
        expect((await one<{ quantity: number }>("SELECT quantity FROM cart_items WHERE cart_id = ? AND product_variant_id = ?",
            [cartId, variantId])).quantity).toBe(7);
    });

    it("rolls back an already-inserted order when the voucher is ineligible at its locked claim", async () => {
        const code = `OC-MIN-${suffix.toUpperCase()}`;
        await db.query(`INSERT INTO vouchers (store_id, code, discount_type, discount_value, min_order_amount,
            applies_to_channel, branch_scope, starts_at, ends_at, status, created_at, updated_at)
            VALUES (${HAPPYSHOP}, ?, 'fixed', '10.0000', '101.0000', 'online', 'all', statement_timestamp() - INTERVAL '1 DAY',
            statement_timestamp() + INTERVAL '1 DAY', 'active', statement_timestamp(), statement_timestamp())`, { replacements: [code] });
        const key = `checkout-ineligible-${suffix}`;
        expect(await service.checkoutOnlinePickup(actor, { checkoutKey: key, branchId,
            items: [{ variantId, quantity: 1 }], recipientName: "Nguyen A",
            recipientPhone: "0900000000", voucherCode: code })).toEqual({ kind: "voucher_not_eligible" });
        expect(Number((await one<{ n: string }>("SELECT COUNT(*) AS n FROM orders WHERE checkout_key = ?", [key])).n)).toBe(0);
        expect(Number((await one<{ n: string }>("SELECT COUNT(*) AS n FROM voucher_redemptions WHERE voucher_code_snapshot = ?", [code])).n)).toBe(0);
    });

    it("allows only one of two different checkout keys to claim the last available unit", async () => {
        const keys = [`race-a-${suffix}`, `race-b-${suffix}`];
        const results = await Promise.all(keys.map((checkoutKey) => service.checkoutOnlinePickup(actor, {
            checkoutKey, branchId, items: [{ variantId, quantity: 1 }],
            recipientName: "Nguyen A", recipientPhone: "0900000000", voucherCode: null,
        })));
        expect(results.map((result) => result.kind).sort()).toEqual(["created", "insufficient_stock"]);
        const createdCount = await one<{ n: string }>("SELECT COUNT(*) AS n FROM orders WHERE checkout_key IN (?, ?)", keys);
        expect(Number(createdCount.n)).toBe(1);
    });

    it("replays two concurrent requests with the same checkout key without duplicate holds or cart consumption", async () => {
        const sizeName = `OC-RETRY-${suffix.toUpperCase()}`;
        await db.query("INSERT INTO sizes (name, created_at, updated_at) VALUES (?, statement_timestamp(), statement_timestamp())", { replacements: [sizeName] });
        const sizeId = (await one<{ id: string }>("SELECT id FROM sizes WHERE name = ?", [sizeName])).id;
        const productId = (await one<{ id: string }>("SELECT product_id AS id FROM product_variants WHERE id = ?", [variantId])).id;
        const sku = `OC-RETRY-${suffix.toUpperCase()}`;
        await db.query(`INSERT INTO product_variants (store_id, product_id, option_key, sku, status, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, ?, ?, 'active', statement_timestamp(), statement_timestamp())`,
            { replacements: [productId, sizeId, sku] });
        const retryVariantId = (await one<{ id: string }>("SELECT id FROM product_variants WHERE sku = ?", [sku])).id;
        await db.query(`INSERT INTO inventories (store_id, branch_id, product_variant_id, stock, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, ?, 1, statement_timestamp(), statement_timestamp())`,
            { replacements: [branchId, retryVariantId] });
        await db.query(`INSERT INTO carts (store_id, customer_id, created_at, updated_at)
            VALUES (${HAPPYSHOP}, ?, statement_timestamp(), statement_timestamp()) ON CONFLICT DO NOTHING`,
        { replacements: [actor.customerId] });
        const cartId = (await one<{ id: string }>("SELECT id FROM carts WHERE customer_id = ?", [actor.customerId])).id;
        await db.query(`INSERT INTO cart_items (store_id, cart_id, product_variant_id, quantity, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, ?, 1, statement_timestamp(), statement_timestamp())`,
            { replacements: [cartId, retryVariantId] });
        const input = { checkoutKey: `checkout-retry-${suffix}`, branchId,
            items: [{ variantId: retryVariantId, quantity: 1 }], recipientName: "Nguyen A",
            recipientPhone: "0900000000", voucherCode: null };
        const results = await Promise.all([service.checkoutOnlinePickup(actor, input), service.checkoutOnlinePickup(actor, input)]);
        expect(results.map((result) => result.kind).sort()).toEqual(["created", "replayed"]);
        const orderId = results.find((result) => result.kind === "created");
        if (!orderId || !('orderId' in orderId)) throw new Error("Concurrent checkout did not create an order.");
        expect(Number((await one<{ count: string }>("SELECT COUNT(*) AS count FROM orders WHERE checkout_key = ?", [input.checkoutKey])).count)).toBe(1);
        expect(Number((await one<{ count: string }>(`SELECT COUNT(*) AS count FROM inventory_reservations WHERE order_item_id IN
            (SELECT id FROM order_items WHERE order_id = ?)`, [orderId.orderId])).count)).toBe(1);
        expect(Number((await one<{ count: string }>("SELECT COUNT(*) AS count FROM outbox_events WHERE aggregate_type = 'order' AND aggregate_id = ?",
            [orderId.orderId])).count)).toBe(1);
        expect(Number((await one<{ count: string }>("SELECT COUNT(*) AS count FROM cart_items WHERE cart_id = ? AND product_variant_id = ?",
            [cartId, retryVariantId])).count)).toBe(0);
    });

    it("cancels only after payment attempts are terminal, releasing voucher and hold atomically", async () => {
        const sizeName = `OC-CANCEL-${suffix.toUpperCase()}`;
        await db.query("INSERT INTO sizes (name, created_at, updated_at) VALUES (?, statement_timestamp(), statement_timestamp())", { replacements: [sizeName] });
        const sizeId = (await one<{ id: string }>("SELECT id FROM sizes WHERE name = ?", [sizeName])).id;
        const productId = (await one<{ id: string }>("SELECT product_id AS id FROM product_variants WHERE id = ?", [variantId])).id;
        const sku = `OC-CANCEL-${suffix.toUpperCase()}`;
        await db.query(`INSERT INTO product_variants (store_id, product_id, option_key, sku, status, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, ?, ?, 'active', statement_timestamp(), statement_timestamp())`,
            { replacements: [productId, sizeId, sku] });
        const cancelVariantId = (await one<{ id: string }>("SELECT id FROM product_variants WHERE sku = ?", [sku])).id;
        await db.query(`INSERT INTO inventories (store_id, branch_id, product_variant_id, stock, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, ?, 1, statement_timestamp(), statement_timestamp())`,
            { replacements: [branchId, cancelVariantId] });
        const checkout = await service.checkoutOnlinePickup(actor, {
            checkoutKey: `checkout-cancel-${suffix}`, branchId, items: [{ variantId: cancelVariantId, quantity: 1 }],
            recipientName: "Nguyen A", recipientPhone: "0900000000", voucherCode,
        });
        expect(checkout.kind).toBe("created");
        if (checkout.kind !== "created") throw new Error("Cancellation fixture checkout failed.");
        const manager: V2AccessContext = { accountId: actor.accountId, storeId: "1", customerId: null, employeeId: null,
            grants: [{ roleCode: "SUPER_ADMIN", scope: { type: "global" }, permissions: ["order.manage.global"] }] };
        const methodCode = `OC-CANCEL-PAY-${suffix.toUpperCase()}`;
        await db.query("INSERT INTO payment_methods (code, name, is_active, created_at, updated_at) VALUES (?, 'Cancel test prepaid', TRUE, statement_timestamp(), statement_timestamp())",
            { replacements: [methodCode] });
        const methodId = (await one<{ id: string }>("SELECT id FROM payment_methods WHERE code = ?", [methodCode])).id;
        await db.query(`INSERT INTO payments (store_id, order_id, payment_method_id, provider, merchant_reference, amount,
            status, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, ?, 'test', ?, '90.0000', 'processing',
            statement_timestamp(), statement_timestamp())`, { replacements: [checkout.orderId, methodId, `OC-CANCEL-${suffix.toUpperCase()}`] });
        expect(await cancellation.cancel(manager, checkout.orderId, "Khách yêu cầu"))
            .toEqual({ kind: "payment_unresolved" });
        expect((await one<{ status: string }>("SELECT status FROM orders WHERE id = ?", [checkout.orderId])).status).toBe("pending");
        await db.query("UPDATE payments SET status = 'failed' WHERE merchant_reference = ?", { replacements: [`OC-CANCEL-${suffix.toUpperCase()}`] });
        expect(await cancellation.cancel(manager, checkout.orderId, "Khách yêu cầu"))
            .toEqual({ kind: "cancelled", orderId: checkout.orderId });
        expect(await cancellation.cancel(manager, checkout.orderId, "Khách yêu cầu"))
            .toEqual({ kind: "replayed", orderId: checkout.orderId });
        const order = await one<{ status: string; fulfillmentStatus: string }>(
            "SELECT status, fulfillment_status AS \"fulfillmentStatus\" FROM orders WHERE id = ?", [checkout.orderId]);
        expect(order).toEqual({ status: "cancelled", fulfillmentStatus: "cancelled" });
        expect((await one<{ status: string }>("SELECT status FROM voucher_redemptions WHERE order_id = ?", [checkout.orderId])).status).toBe("released");
        expect((await one<{ status: string }>(`SELECT status FROM inventory_reservations WHERE order_item_id IN
            (SELECT id FROM order_items WHERE order_id = ?)`, [checkout.orderId])).status).toBe("released");
        expect((await one<{ stock: number }>("SELECT stock FROM inventories WHERE branch_id = ? AND product_variant_id = ?",
            [branchId, cancelVariantId])).stock).toBe(1);
        expect(Number((await one<{ n: string }>("SELECT COUNT(*) AS n FROM outbox_events WHERE aggregate_type = 'order' AND aggregate_id = ?",
            [checkout.orderId])).n)).toBe(2);
    });

    it("cancels an unpaid pickup after its hold expired without restoring stock twice", async () => {
        const sizeName = `OC-EXPIRE-${suffix.toUpperCase()}`;
        await db.query("INSERT INTO sizes (name, created_at, updated_at) VALUES (?, statement_timestamp(), statement_timestamp())", { replacements: [sizeName] });
        const sizeId = (await one<{ id: string }>("SELECT id FROM sizes WHERE name = ?", [sizeName])).id;
        const productId = (await one<{ id: string }>("SELECT product_id AS id FROM product_variants WHERE id = ?", [variantId])).id;
        const sku = `OC-EXPIRE-${suffix.toUpperCase()}`;
        await db.query(`INSERT INTO product_variants (store_id, product_id, option_key, sku, status, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, ?, ?, 'active', statement_timestamp(), statement_timestamp())`,
            { replacements: [productId, sizeId, sku] });
        const expiringVariantId = (await one<{ id: string }>("SELECT id FROM product_variants WHERE sku = ?", [sku])).id;
        await db.query(`INSERT INTO inventories (store_id, branch_id, product_variant_id, stock, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, ?, 1, statement_timestamp(), statement_timestamp())`,
            { replacements: [branchId, expiringVariantId] });
        const checkout = await service.checkoutOnlinePickup(actor, { checkoutKey: `checkout-expire-${suffix}`, branchId,
            items: [{ variantId: expiringVariantId, quantity: 1 }], recipientName: "Nguyen A",
            recipientPhone: "0900000000", voucherCode });
        expect(checkout.kind).toBe("created");
        if (checkout.kind !== "created") throw new Error("Expiry checkout fixture failed.");
        const holdId = (await one<{ id: string }>(`SELECT id FROM inventory_reservations WHERE order_item_id IN
            (SELECT id FROM order_items WHERE order_id = ?)`, [checkout.orderId])).id;
        await db.query("UPDATE inventory_reservations SET expires_at = statement_timestamp() - INTERVAL '1 SECOND' WHERE id = ?",
            { replacements: [holdId] });
        const expiry = new SequelizeInventoryReservationExpiryV2Repository(createSalesV2Persistence(db));
        expect(await expiry.expireCandidate(happyshop, serializeEntityId(holdId))).toEqual({ kind: "expired" });
        const manager: V2AccessContext = { accountId: actor.accountId, storeId: "1", customerId: null, employeeId: null,
            grants: [{ roleCode: "SUPER_ADMIN", scope: { type: "global" }, permissions: ["order.manage.global"] }] };
        expect(await cancellation.cancel(manager, checkout.orderId, "Giữ hàng quá hạn"))
            .toEqual({ kind: "cancelled", orderId: checkout.orderId });
        expect((await one<{ status: string }>("SELECT status FROM orders WHERE id = ?", [checkout.orderId])).status).toBe("cancelled");
        expect((await one<{ status: string }>("SELECT status FROM voucher_redemptions WHERE order_id = ?", [checkout.orderId])).status).toBe("released");
        expect((await one<{ status: string }>("SELECT status FROM inventory_reservations WHERE id = ?", [holdId])).status).toBe("expired");
        expect((await one<{ stock: number }>("SELECT stock FROM inventories WHERE branch_id = ? AND product_variant_id = ?",
            [branchId, expiringVariantId])).stock).toBe(1);
        expect(Number((await one<{ count: string }>("SELECT COUNT(*) AS count FROM inventory_movements WHERE order_item_id IN (SELECT id FROM order_items WHERE order_id = ?)",
            [checkout.orderId])).count)).toBe(0);
    });

    it("does not report replay for an unsupported delivery order", async () => {
        const manager: V2AccessContext = { accountId: actor.accountId, storeId: "1", customerId: null, employeeId: null,
            grants: [{ roleCode: "SUPER_ADMIN", scope: { type: "global" }, permissions: ["order.manage.global"] }] };
        for (const status of ["cancelled", "confirmed"] as const) {
            const code = `OC-DEL-${status}-${suffix}`;
            await db.query(`INSERT INTO orders (store_id, code, checkout_key, customer_id, fulfillment_branch_id,
                created_by_account_id, channel, fulfillment_type, fulfillment_status, status,
                subtotal_amount, discount_amount, shipping_fee, total_amount, placed_at, created_at, updated_at)
                VALUES (${HAPPYSHOP}, ?, ?, ?, ?, ?, 'online', 'delivery', ?, ?, 0, 0, 0, 0,
                statement_timestamp(), statement_timestamp(), statement_timestamp())`,
            { replacements: [code, code, actor.customerId, branchId, actor.accountId,
                status === "cancelled" ? "cancelled" : "unfulfilled", status] });
            const orderId = (await one<{ id: string }>("SELECT id FROM orders WHERE code = ?", [code])).id;
            if (status === "cancelled") {
                expect(await cancellation.cancel(manager, orderId, "Test unsupported type"))
                    .toEqual({ kind: "order_not_cancellable" });
            } else {
                expect(await confirmation.confirm(manager, orderId)).toEqual({ kind: "order_not_pending" });
            }
        }
    });

    it("keeps the V2 HTTP envelope while executing the actual PostgreSQL checkout transaction", async () => {
        const sizeName = `OC-HTTP-${suffix.toUpperCase()}`;
        await db.query("INSERT INTO sizes (name, created_at, updated_at) VALUES (?, statement_timestamp(), statement_timestamp())", { replacements: [sizeName] });
        const sizeId = (await one<{ id: string }>("SELECT id FROM sizes WHERE name = ?", [sizeName])).id;
        const productId = (await one<{ id: string }>("SELECT product_id AS id FROM product_variants WHERE id = ?", [variantId])).id;
        const sku = `OC-HTTP-${suffix.toUpperCase()}`;
        await db.query(`INSERT INTO product_variants (store_id, product_id, option_key, sku, status, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, ?, ?, 'active', statement_timestamp(), statement_timestamp())`,
            { replacements: [productId, sizeId, sku] });
        const httpVariantId = (await one<{ id: string }>("SELECT id FROM product_variants WHERE sku = ?", [sku])).id;
        await db.query(`INSERT INTO inventories (store_id, branch_id, product_variant_id, stock, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, ?, 1, statement_timestamp(), statement_timestamp())`,
            { replacements: [branchId, httpVariantId] });
        const response = await request(httpApp).post("/api/v1/order/create").send({
            checkoutKey: `checkout-http-${suffix}`, branchId, recipientName: "Nguyen HTTP",
            recipientPhone: "0901234567", voucherCode: null, items: [{ variantId: httpVariantId, quantity: 1 }],
        }).expect(200);
        expect(response.body).toMatchObject({ EM: "Create order successfully", EC: "0",
            DT: { orderId: expect.any(String) } });
        const orderId = response.body.DT.orderId as string;
        expect((await one<{ status: string; fulfillmentStatus: string }>(
            "SELECT status, fulfillment_status AS \"fulfillmentStatus\" FROM orders WHERE id = ?", [orderId],
        ))).toEqual({ status: "pending", fulfillmentStatus: "unfulfilled" });
        expect((await one<{ status: string }>(`SELECT status FROM inventory_reservations WHERE order_item_id IN
            (SELECT id FROM order_items WHERE order_id = ?)`, [orderId]))).toEqual({ status: "active" });
    });

    it("confirms paid pickup and cancels unpaid pickup through the V2 HTTP lifecycle transaction", async () => {
        const sizeName = `OC-LIFE-${suffix.toUpperCase()}`;
        await db.query("INSERT INTO sizes (name, created_at, updated_at) VALUES (?, statement_timestamp(), statement_timestamp())", { replacements: [sizeName] });
        const sizeId = (await one<{ id: string }>("SELECT id FROM sizes WHERE name = ?", [sizeName])).id;
        const productId = (await one<{ id: string }>("SELECT product_id AS id FROM product_variants WHERE id = ?", [variantId])).id;
        const sku = `OC-LIFE-${suffix.toUpperCase()}`;
        await db.query(`INSERT INTO product_variants (store_id, product_id, option_key, sku, status, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, ?, ?, 'active', statement_timestamp(), statement_timestamp())`,
            { replacements: [productId, sizeId, sku] });
        const lifecycleVariantId = (await one<{ id: string }>("SELECT id FROM product_variants WHERE sku = ?", [sku])).id;
        await db.query(`INSERT INTO inventories (store_id, branch_id, product_variant_id, stock, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, ?, 2, statement_timestamp(), statement_timestamp())`,
            { replacements: [branchId, lifecycleVariantId] });
        const paid = await service.checkoutOnlinePickup(actor, { checkoutKey: `checkout-lifecycle-paid-${suffix}`,
            branchId, recipientName: "Nguyen Lifecycle", recipientPhone: "0901234567", voucherCode: null,
            items: [{ variantId: lifecycleVariantId, quantity: 1 }] });
        expect(paid.kind).toBe("created");
        if (paid.kind !== "created") throw new Error("Paid lifecycle checkout fixture failed.");
        const paymentCode = `OC-LIFE-PAY-${suffix.toUpperCase()}`;
        await db.query("INSERT INTO payment_methods (code, name, is_active, created_at, updated_at) VALUES (?, 'Lifecycle payment', TRUE, statement_timestamp(), statement_timestamp())",
            { replacements: [paymentCode] });
        const paymentMethodId = (await one<{ id: string }>("SELECT id FROM payment_methods WHERE code = ?", [paymentCode])).id;
        await db.query(`INSERT INTO payments (store_id, order_id, payment_method_id, provider, merchant_reference, amount,
            status, paid_at, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, ?, 'test', ?, '100.0000', 'completed',
            statement_timestamp(), statement_timestamp(), statement_timestamp())`,
        { replacements: [paid.orderId, paymentMethodId, `OC-LIFE-PAY-${suffix.toUpperCase()}`] });
        await request(lifecycleHttpApp).post(`/api/v1/order/${paid.orderId}/confirm`).expect(200)
            .expect({ EM: "Update order status successfully", EC: "0", DT: { orderId: paid.orderId } });
        expect((await one<{ status: string }>("SELECT status FROM orders WHERE id = ?", [paid.orderId]))).toEqual({ status: "confirmed" });

        const unpaid = await service.checkoutOnlinePickup(actor, { checkoutKey: `checkout-lifecycle-unpaid-${suffix}`,
            branchId, recipientName: "Nguyen Lifecycle", recipientPhone: "0901234567", voucherCode: null,
            items: [{ variantId: lifecycleVariantId, quantity: 1 }] });
        expect(unpaid.kind).toBe("created");
        if (unpaid.kind !== "created") throw new Error("Unpaid lifecycle checkout fixture failed.");
        await request(lifecycleHttpApp).post(`/api/v1/order/${unpaid.orderId}/cancel`)
            .send({ reason: "Customer requested cancellation" }).expect(200)
            .expect({ EM: "Update order status successfully", EC: "0", DT: { orderId: unpaid.orderId } });
        expect((await one<{ status: string }>("SELECT status FROM orders WHERE id = ?", [unpaid.orderId]))).toEqual({ status: "cancelled" });
        expect((await one<{ status: string }>(`SELECT status FROM inventory_reservations WHERE order_item_id IN
            (SELECT id FROM order_items WHERE order_id = ?)`, [unpaid.orderId]))).toEqual({ status: "released" });
    });
});
