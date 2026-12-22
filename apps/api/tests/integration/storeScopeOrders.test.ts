import { randomUUID } from "node:crypto";
import express, { type RequestHandler } from "express";
import { QueryTypes, type Sequelize } from "sequelize";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { env } from "../../src/config/env.js";
import { createV2Sequelize } from "../../src/database/v2/connection.js";
import { runV2Migrations } from "../../src/database/v2/migrate.js";
import { createSalesV2Persistence } from "../../src/database/v2/models.js";
import type { V2Persistence } from "../../src/database/v2/persistence.js";
import { seedV2Database } from "../../src/database/v2/seed.js";
import { CatalogCategoryCommandV2Service } from "../../src/modules/catalog/application/catalog-category-command-v2.service.js";
import { CatalogProductCommandV2Service } from "../../src/modules/catalog/application/catalog-product-command-v2.service.js";
import type { CatalogMediaProvider } from "../../src/modules/catalog/application/catalog-media-provider.js";
import { CatalogVariantCommandV2Service } from "../../src/modules/catalog/application/catalog-variant-command-v2.service.js";
import { SequelizeCatalogCategoryCommandV2Repository } from "../../src/modules/catalog/persistence/catalog-category-command-v2.repository.js";
import { SequelizeCatalogProductCommandV2Repository } from "../../src/modules/catalog/persistence/catalog-product-command-v2.repository.js";
import { SequelizeCatalogVariantCommandV2Repository } from "../../src/modules/catalog/persistence/catalog-variant-command-v2.repository.js";
import { CartMutationV2Service } from "../../src/modules/commerce/application/cart-mutation-v2.service.js";
import { CartQueryV2Service } from "../../src/modules/commerce/application/cart-query-v2.service.js";
import { OrderCancellationV2Service } from "../../src/modules/commerce/application/order-cancellation-v2.service.js";
import { OrderCheckoutV2Service, type OnlinePickupCheckoutInput } from "../../src/modules/commerce/application/order-checkout-v2.service.js";
import { OrderConfirmationV2Service } from "../../src/modules/commerce/application/order-confirmation-v2.service.js";
import { OrderQueryV2Service } from "../../src/modules/commerce/application/order-query-v2.service.js";
import { VoucherDirectoryV2Service } from "../../src/modules/commerce/application/voucher-directory-v2.service.js";
import { createVoucherDirectoryV2Router } from "../../src/modules/commerce/interfaces/http/voucher-directory-v2.routes.js";
import { SequelizeCartMutationV2Repository } from "../../src/modules/commerce/persistence/cart-mutation-v2.repository.js";
import { SequelizeCartQueryV2Repository } from "../../src/modules/commerce/persistence/cart-query-v2.repository.js";
import { SequelizeCartVariantV2Resolver } from "../../src/modules/commerce/persistence/cart-variant-v2.resolver.js";
import { SequelizeOrderCancellationV2Repository } from "../../src/modules/commerce/persistence/order-cancellation-v2.repository.js";
import { SequelizeOrderCheckoutV2Repository } from "../../src/modules/commerce/persistence/order-checkout-v2.repository.js";
import { SequelizeOrderConfirmationV2Repository } from "../../src/modules/commerce/persistence/order-confirmation-v2.repository.js";
import { SequelizeOrderQueryV2Repository } from "../../src/modules/commerce/persistence/order-query-v2.repository.js";
import { SequelizeVoucherClaimV2Repository } from "../../src/modules/commerce/persistence/voucher-claim-v2.repository.js";
import { SequelizeVoucherDirectoryV2Repository } from "../../src/modules/commerce/persistence/voucher-directory-v2.repository.js";
import { SequelizeVoucherTransitionV2Repository } from "../../src/modules/commerce/persistence/voucher-transition-v2.repository.js";
import type { V2AccessContext } from "../../src/modules/identity-access/application/access-context.js";
import type { AccountPasswordV2Service } from "../../src/modules/identity-access/application/account-password-v2.service.js";
import type { BackofficeAuthV2Service } from "../../src/modules/identity-access/application/backoffice-auth-v2.service.js";
import { BranchV2Service } from "../../src/modules/identity-access/application/branch-v2.service.js";
import { CustomerAuthV2Service } from "../../src/modules/identity-access/application/customer-auth-v2.service.js";
import { CustomerProfileV2Service } from "../../src/modules/identity-access/application/customer-profile-v2.service.js";
import { createIdentityV2Routes } from "../../src/modules/identity-access/interfaces/http/identity-v2.routes.js";
import { SequelizeBranchV2Repository } from "../../src/modules/identity-access/persistence/branch-v2.repository.js";
import { SequelizeCustomerAuthV2Repository } from "../../src/modules/identity-access/persistence/customer-auth-v2.repository.js";
import { SequelizeCustomerProfileV2Repository } from "../../src/modules/identity-access/persistence/customer-profile-v2.repository.js";
import { SequelizeV2AccessContextRepository } from "../../src/modules/identity-access/persistence/v2-access-context.repository.js";
import { InventoryAdjustmentV2Service } from "../../src/modules/inventory-transfer/application/inventory-adjustment-v2.service.js";
import { InventoryBalanceV2Service } from "../../src/modules/inventory-transfer/application/inventory-balance-v2.service.js";
import { InventoryReservationConfirmationV2Service } from "../../src/modules/inventory-transfer/application/inventory-reservation-confirmation-v2.service.js";
import { InventoryReservationConsumeV2Service } from "../../src/modules/inventory-transfer/application/inventory-reservation-consume-v2.service.js";
import { InventoryReservationExpiryV2Worker } from "../../src/modules/inventory-transfer/application/inventory-reservation-expiry-v2.worker.js";
import { InventoryReservationReleaseV2Service } from "../../src/modules/inventory-transfer/application/inventory-reservation-release-v2.service.js";
import { InventoryReservationV2Service } from "../../src/modules/inventory-transfer/application/inventory-reservation-v2.service.js";
import { SequelizeInventoryAdjustmentV2Repository } from "../../src/modules/inventory-transfer/persistence/inventory-adjustment-v2.repository.js";
import { SequelizeInventoryBalanceV2Repository } from "../../src/modules/inventory-transfer/persistence/inventory-balance-v2.repository.js";
import { SequelizeInventoryReservationExpiryV2Repository } from "../../src/modules/inventory-transfer/persistence/inventory-reservation-expiry-v2.repository.js";
import { SequelizeInventoryReservationV2Repository } from "../../src/modules/inventory-transfer/persistence/inventory-reservation-v2.repository.js";
import { createCatalogCommerceV2Router } from "../../src/routes/catalog-commerce-v2.js";
import { createIdentityV2Router } from "../../src/routes/identity-v2.js";
import { createOrderV2Router } from "../../src/routes/order-v2.js";
import { signV2AccessToken } from "../../src/security/v2-access-token.js";
import { serializeEntityId } from "../../src/shared/contracts/database-scalars.js";
import { openTestShop } from "./support/testShop.js";

type Shop = { outlet: string; product: string; variant: string };
type Order = { id: string; item: string; hold: string };
const tables = ["customers", "carts", "cart_items", "vouchers", "voucher_redemptions", "orders", "order_items",
    "order_status_history", "payments", "inventories", "inventory_reservations", "inventory_movements", "outbox_events"];
const kind = (value: string) => ({ kind: value });
const eid = serializeEntityId;
const pass: RequestHandler = (_request, _response, next) => next();
/** Password hashing is not under test here. */
const passwordHasher = { hash: async (value: string) => `h:${value}`, compare: async (value: string, hash: string) => hash === `h:${value}` };
const verificationGateway = { claim: async () => ({ success: true } as const), release: async () => true, finalize: async () => true };

describe.skipIf(process.env.RUN_DATABASE_V2_TESTS !== "true")("Customers and orders of two shops on PostgreSQL", () => {
    let db: Sequelize;
    let persistence: V2Persistence;
    let app: express.Express;
    let platformAdmin: string, size: string, paymentMethod: string;
    let happyshop: V2AccessContext, a: V2AccessContext, b: V2AccessContext;
    /** Lan buys in both shops with one account. */
    let lan: string, lanPhones: { a: string; b: string };
    let lanInA: V2AccessContext, lanInB: V2AccessContext;
    let inA: Shop, inB: Shop;

    let contexts: SequelizeV2AccessContextRepository;
    let branches: BranchV2Service, adjust: InventoryAdjustmentV2Service, balances: InventoryBalanceV2Service;
    let editCategory: CatalogCategoryCommandV2Service;
    let editProduct: CatalogProductCommandV2Service, editVariant: CatalogVariantCommandV2Service;
    let cart: CartMutationV2Service, carts: CartQueryV2Service, variants: SequelizeCartVariantV2Resolver;
    let vouchers: VoucherDirectoryV2Service, checkout: OrderCheckoutV2Service, orders: OrderQueryV2Service;
    let confirmation: OrderConfirmationV2Service, cancellation: OrderCancellationV2Service;
    let holds: SequelizeInventoryReservationV2Repository, expiry: SequelizeInventoryReservationExpiryV2Repository;
    let reserve: InventoryReservationV2Service, consume: InventoryReservationConsumeV2Service;
    let auth: CustomerAuthV2Service, profiles: CustomerProfileV2Service;

    const rows = <T extends object>(sql: string, replacements: unknown[] = []) =>
        db.query<T>(sql, { type: QueryTypes.SELECT, replacements });
    const run = (sql: string, replacements: unknown[] = []) => db.query(sql, { replacements });
    const count = async (table: string, storeId: string) => Number((await rows<{ n: string }>(
        `SELECT COUNT(*) AS n FROM ${table} WHERE store_id = ?`, [storeId]))[0]!.n);
    const snapshot = (storeId: string) => Promise.all(tables.map((table) =>
        rows(`SELECT * FROM ${table} WHERE store_id = ? ORDER BY id`, [storeId])));
    const need = <T extends object, K extends string>(result: T, key: K): string => {
        if (!(key in result)) throw new Error(`Fixture failed: ${JSON.stringify(result)}`);
        return String(result[key as unknown as keyof T]);
    };
    const phone = () => `09${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;

    /** The same voucher code, SKU and checkout key in every shop, at different prices and discounts. */
    const suffix = randomUUID().slice(0, 8).toUpperCase();
    const code = `SALE-${suffix}`;
    const addVoucher = (storeId: string, voucherCode: string, percent: number) => run(
        `INSERT INTO vouchers (store_id, code, discount_type, discount_value, min_order_amount, applies_to_channel,
            branch_scope, usage_limit, starts_at, ends_at, status, created_at, updated_at)
         VALUES (?, ?, 'percent', ?, '0.0000', 'online', 'all', 10, statement_timestamp() - INTERVAL '1 DAY',
            statement_timestamp() + INTERVAL '1 DAY', 'active', statement_timestamp(), statement_timestamp())`,
        [storeId, voucherCode, percent]);
    const fill = async (owner: V2AccessContext, price: string, percent: number): Promise<Shop> => {
        const created = await branches.create(owner, { code: `QUAY-${suffix}`, name: "Quầy", address: "1 Lê Lợi", type: "branch" });
        const outlet = need((created as { branch?: object }).branch ?? created, "id");
        const categoryId = need(await editCategory.create(owner, { name: "Ghế" }), "id");
        const product = need(await editProduct.create(owner, { name: "Ghế", price, categoryId, status: "active" }), "id");
        const variant = need(await editVariant.create(owner, product, { sizeId: size, sku: `GHE-${suffix}` }), "id");
        expect(await adjust.adjust(owner, { branchId: outlet, variantId: variant, quantityDelta: 100,
            reason: "opening", idempotencyKey: `opening-${suffix}` })).toMatchObject(kind("adjusted"));
        await addVoucher(owner.storeId, code, percent);
        return { outlet, product, variant };
    };
    const joinAsCustomer = async (accountId: string, storeId: string, phoneNumber: string) => {
        await run(`INSERT INTO customers (store_id, account_id, full_name, phone, status, loyalty_points, created_at, updated_at)
            VALUES (?, ?, 'Lan', ?, 'active', 0, statement_timestamp(), statement_timestamp())`, [storeId, accountId, phoneNumber]);
        return (await contexts.findActiveByAccountId(accountId, storeId))!;
    };
    const buy = (buyer: V2AccessContext, shop: Shop, checkoutKey: string, over: Partial<OnlinePickupCheckoutInput> = {}) =>
        checkout.checkoutOnlinePickup(buyer, { checkoutKey, branchId: shop.outlet, items: [{ variantId: shop.variant, quantity: 1 }],
            recipientName: "Lan", recipientPhone: "0900000000", voucherCode: code, ...over });
    const placed = async (buyer: V2AccessContext, shop: Shop, over: Partial<OnlinePickupCheckoutInput> = {}): Promise<Order> => {
        const id = need(await buy(buyer, shop, randomUUID(), over), "orderId");
        const [line] = await rows<{ item: string; hold: string }>(`SELECT oi.id AS item, r.id AS hold FROM order_items oi
            JOIN inventory_reservations r ON r.order_item_id = oi.id WHERE oi.order_id = ?`, [id]);
        return { id, ...line! };
    };
    const pay = (orderId: string) => run(
        `INSERT INTO payments (store_id, order_id, payment_method_id, provider, merchant_reference, amount, status, paid_at, created_at, updated_at)
         SELECT store_id, id, ?, 'test', ?, total_amount, 'completed', statement_timestamp(), statement_timestamp(), statement_timestamp()
         FROM orders WHERE id = ?`, [paymentMethod, randomUUID(), orderId]);
    const lapse = (order: Order) => run(
        "UPDATE inventory_reservations SET expires_at = statement_timestamp() - INTERVAL '1 SECOND' WHERE id = ?", [order.hold]);
    const holdStatus = async (order: Order) =>
        (await rows<{ status: string }>("SELECT status FROM inventory_reservations WHERE id = ?", [order.hold]))[0]!.status;

    beforeAll(async () => {
        const target = env.V2_MIGRATIONS_TARGET_DATABASE;
        if (!target?.endsWith("_test")) throw new Error("Requires an isolated test database.");
        await runV2Migrations("up");
        db = createV2Sequelize(target);
        persistence = createSalesV2Persistence(db);
        contexts = new SequelizeV2AccessContextRepository(persistence);
        const email = `order-admin-${randomUUID()}@example.test`;
        await seedV2Database(db, { email, password: "scope-admin-password-123" });
        const [admin] = await rows<{ id: string }>("SELECT id FROM accounts WHERE email = ?", [email]);
        happyshop = (await contexts.findActiveByAccountId(admin!.id))!;
        platformAdmin = `Bearer ${signV2AccessToken({ version: 2, accountId: admin!.id, customerId: null,
            employeeId: null, roleGrants: [{ roleCode: "SUPER_ADMIN", scope: { type: "global" } }] })}`;
        size = (await rows<{ id: string }>(`INSERT INTO sizes (name, created_at, updated_at)
            VALUES (?, statement_timestamp(), statement_timestamp()) RETURNING id`, [`size-${randomUUID()}`]))[0]!.id;
        paymentMethod = (await rows<{ id: string }>(`INSERT INTO payment_methods (code, name, created_at, updated_at)
            VALUES (?, 'Test', statement_timestamp(), statement_timestamp()) RETURNING id`, [`SCOPE-${suffix}`]))[0]!.id;

        branches = new BranchV2Service({ repository: new SequelizeBranchV2Repository(persistence) });
        adjust = new InventoryAdjustmentV2Service({ repository: new SequelizeInventoryAdjustmentV2Repository(persistence) });
        balances = new InventoryBalanceV2Service({ repository: new SequelizeInventoryBalanceV2Repository(persistence) });
        editCategory = new CatalogCategoryCommandV2Service({ repository: new SequelizeCatalogCategoryCommandV2Repository(persistence) });
        editProduct = new CatalogProductCommandV2Service({ repository: new SequelizeCatalogProductCommandV2Repository(persistence) });
        editVariant = new CatalogVariantCommandV2Service({ repository: new SequelizeCatalogVariantCommandV2Repository(persistence) });
        cart = new CartMutationV2Service({ repository: new SequelizeCartMutationV2Repository(persistence) });
        carts = new CartQueryV2Service({ repository: new SequelizeCartQueryV2Repository(persistence) });
        variants = new SequelizeCartVariantV2Resolver(persistence);
        vouchers = new VoucherDirectoryV2Service(new SequelizeVoucherDirectoryV2Repository(persistence));
        checkout = new OrderCheckoutV2Service({ repository: new SequelizeOrderCheckoutV2Repository(persistence) });
        orders = new OrderQueryV2Service({ repository: new SequelizeOrderQueryV2Repository(persistence) });
        confirmation = new OrderConfirmationV2Service({ repository: new SequelizeOrderConfirmationV2Repository(persistence) });
        cancellation = new OrderCancellationV2Service({ repository: new SequelizeOrderCancellationV2Repository(persistence) });
        holds = new SequelizeInventoryReservationV2Repository(persistence);
        expiry = new SequelizeInventoryReservationExpiryV2Repository(persistence);
        reserve = new InventoryReservationV2Service({ repository: holds });
        consume = new InventoryReservationConsumeV2Service({ repository: holds });
        auth = new CustomerAuthV2Service({ repository: new SequelizeCustomerAuthV2Repository(persistence),
            verificationGateway, passwordHasher, emailVerificationRequired: false });
        profiles = new CustomerProfileV2Service({ repository: new SequelizeCustomerProfileV2Repository(persistence) });
        app = express();
        app.use(express.json());
        app.use(createIdentityV2Router({ persistence, loginRateLimit: pass, emailVerificationRequired: false }));
        app.use(createOrderV2Router(persistence));
        app.use(createCatalogCommerceV2Router({ persistence, mediaProvider: {} as CatalogMediaProvider }));
    }, 60_000);
    beforeEach(async () => {
        a = await openTestShop(persistence);
        b = await openTestShop(persistence);
        inA = await fill(a, "100.0000", 10);
        inB = await fill(b, "200.0000", 20);
        lan = (await rows<{ id: string }>(`INSERT INTO accounts (email, password_hash, status, email_verified_at, created_at, updated_at)
            VALUES (?, 'h:lan-password', 'active', statement_timestamp(), statement_timestamp(), statement_timestamp()) RETURNING id`,
            [`${randomUUID()}@example.test`]))[0]!.id;
        await run(`INSERT INTO account_roles (account_id, role_id, scope_type, scope_key, assigned_at)
            SELECT ?, id, 'global', 'GLOBAL', statement_timestamp() FROM roles WHERE code = 'CUSTOMER'`, [lan]);
        lanPhones = { a: phone(), b: phone() };
        lanInA = await joinAsCustomer(lan, a.storeId, lanPhones.a);
        lanInB = await joinAsCustomer(lan, b.storeId, lanPhones.b);
    }, 30_000);
    afterAll(async () => db?.close());

    it("carries whole orders inside the shop of the buyer", async () => {
        const before = await snapshot(happyshop.storeId);
        const handover = `handover-${randomUUID()}`;
        for (const [owner, buyer, shop, total] of [[a, lanInA, inA, "90.0000"], [b, lanInB, inB, "160.0000"]] as const) {
            expect(await cart.add(buyer, { productVariantId: shop.variant, quantity: 4 })).toEqual({ kind: "added", quantity: 4 });
            const sold = await placed(buyer, shop);
            expect(await orders.detail(owner, sold.id)).toMatchObject({ order: { totalAmount: total } });
            await pay(sold.id);
            expect(await confirmation.confirm(owner, sold.id)).toEqual({ kind: "confirmed", orderId: sold.id });
            await run("UPDATE orders SET fulfillment_status = 'fulfilled' WHERE id = ?", [sold.id]);
            // Both shops use the same operation key.
            expect(await consume.consume(owner, sold.hold, handover, owner.accountId)).toEqual({ kind: "consumed", balanceAfter: 99 });
            const cancelled = await placed(buyer, shop);
            expect(await cancellation.cancel(owner, cancelled.id, "Khách đổi ý")).toEqual({ kind: "cancelled", orderId: cancelled.id });
            const lapsed = await placed(buyer, shop);
            await lapse(lapsed);
            expect(await expiry.expireCandidate(owner, eid(lapsed.hold))).toEqual(kind("expired"));
            const counts = Object.fromEntries(await Promise.all(tables.map(async (table) =>
                [table, await count(table, owner.storeId)] as const)));
            expect(counts).toEqual({ customers: 1, carts: 1, cart_items: 1, vouchers: 1, voucher_redemptions: 3, orders: 3,
                order_items: 3, order_status_history: 5, payments: 1, inventories: 1, inventory_reservations: 3,
                inventory_movements: 2, outbox_events: 8 });
            expect((await rows<{ type: string }>("SELECT event_type AS type FROM outbox_events WHERE store_id = ? AND event_type LIKE 'commerce.%' ORDER BY id",
                [owner.storeId])).map(({ type }) => type.replace("commerce.order.", "")))
                .toEqual(["created", "confirmed", "created", "cancelled", "created"]);
            expect(await rows("SELECT status FROM voucher_redemptions WHERE store_id = ? ORDER BY id", [owner.storeId]))
                .toEqual([{ status: "redeemed" }, { status: "released" }, { status: "reserved" }]);
            expect(await carts.getOwnCart(buyer)).toMatchObject({ page: { totalItems: 1, items: [{ quantity: 1 }] } });
            expect(await balances.get(owner, shop.outlet, shop.variant)).toMatchObject({ balance: { stock: 99, reserved: 0 } });
        }
        expect(await snapshot(happyshop.storeId)).toEqual(before);
    });

    it("keeps a cart in its shop", async () => {
        expect(await cart.add(lanInB, { productVariantId: inB.variant, quantity: 2 })).toEqual({ kind: "added", quantity: 2 });
        const [line] = await rows<{ id: string }>("SELECT id FROM cart_items WHERE store_id = ?", [b.storeId]);
        const before = [await snapshot(a.storeId), await snapshot(b.storeId)];
        expect(await variants.findActiveId(a, eid(inA.product), eid(size))).toBe(inA.variant);
        expect(await variants.findActiveId(a, eid(inB.product), eid(size))).toBeNull();
        expect(await carts.getOwnCart(lanInA)).toMatchObject({ page: { totalItems: 0, items: [] } });
        expect(await cart.add(lanInA, { productVariantId: inB.variant, quantity: 1 })).toEqual(kind("variant_unavailable"));
        expect(await cart.update(lanInA, { cartItemId: line!.id, quantity: 9 })).toEqual(kind("item_not_found"));
        expect(await cart.remove(lanInA, { cartItemId: line!.id })).toEqual(kind("item_not_found"));

        // A customer id of the other shop opens nothing either.
        const repository = new SequelizeCartMutationV2Repository(persistence);
        const customer = eid(lanInB.customerId);
        expect(await new SequelizeCartQueryV2Repository(persistence).listByCustomerId(a, customer, { page: 1, limit: 20 }))
            .toMatchObject({ totalItems: 0, items: [] });
        await expect(repository.add(a, customer, eid(inA.variant), 1)).rejects.toThrow("Cart was not created.");
        expect(await repository.update(a, customer, eid(line!.id), 9)).toEqual(kind("item_not_found"));
        expect(await repository.remove(a, customer, eid(line!.id))).toEqual(kind("item_not_found"));
        expect([await snapshot(a.storeId), await snapshot(b.storeId)]).toEqual(before);
    });

    it("lists the vouchers of one shop with the uses left in it", async () => {
        await placed(lanInB, inB);
        expect(await vouchers.listActiveOnline(a)).toMatchObject({ kind: "vouchers",
            vouchers: [{ code, discountValue: "10.0000", remainingUses: 10 }] });
        expect(await vouchers.listActiveOnline(b)).toMatchObject({ kind: "vouchers",
            vouchers: [{ code, discountValue: "20.0000", remainingUses: 9 }] });
    });

    it("refuses a checkout that mixes two shops and changes nothing", async () => {
        const onlyInB = `ONLY-B-${suffix}`;
        await addVoucher(b.storeId, onlyInB, 50);
        const before = [await snapshot(a.storeId), await snapshot(b.storeId)];
        const attempt = (over: Partial<OnlinePickupCheckoutInput>) => buy(lanInA, inA, randomUUID(), over);
        expect(await attempt({ items: [{ variantId: inB.variant, quantity: 1 }] })).toEqual(kind("product_unavailable"));
        expect(await attempt({ items: [{ variantId: inA.variant, quantity: 1 }, { variantId: inB.variant, quantity: 1 }] }))
            .toEqual(kind("product_unavailable"));
        expect(await attempt({ branchId: inB.outlet })).toEqual(kind("branch_unavailable"));
        expect(await attempt({ voucherCode: onlyInB })).toEqual(kind("voucher_not_eligible"));
        expect(await new SequelizeOrderCheckoutV2Repository(persistence).checkoutOnlinePickup(a, {
            checkoutKey: randomUUID(), accountId: eid(lan), customerId: eid(lanInB.customerId), branchId: eid(inA.outlet),
            items: [{ variantId: eid(inA.variant), quantity: 1 }], recipientName: "Lan", recipientPhone: "0900000000",
            voucherCode: null, expiresAt: new Date(Date.now() + 60_000) })).toEqual(kind("checkout_unavailable"));
        expect([await snapshot(a.storeId), await snapshot(b.storeId)]).toEqual(before);
    });

    it("accepts the same checkout key and hold key in two shops", async () => {
        const key = randomUUID();
        const first = await buy(lanInA, inA, key);
        const second = await buy(lanInB, inB, key);
        expect([first, second]).toMatchObject([kind("created"), kind("created")]);
        expect(await buy(lanInA, inA, key)).toEqual({ ...first, kind: "replayed" });
        expect(await buy(lanInB, inB, key)).toEqual({ ...second, kind: "replayed" });

        const input = { idempotencyKey: randomUUID(), expiresAt: new Date(Date.now() + 60_000) };
        for (const [shop, buyer, ids] of [[a, lanInA, inA], [b, lanInB, inB]] as const) {
            const order = await placed(buyer, ids);
            await run("DELETE FROM inventory_reservations WHERE id = ?", [order.hold]);
            const held = await reserve.reserveOrderItem(shop, { ...input, orderItemId: order.item });
            expect(held).toMatchObject({ kind: "reserved", quantity: 1 });
            expect(await reserve.reserveOrderItem(shop, { ...input, orderItemId: order.item })).toEqual({ ...held, kind: "replayed" });
        }
    });

    it("lists, counts and opens only the orders of the asked shop", async () => {
        const mine = await placed(lanInA, inA);
        const theirs = await placed(lanInB, inB);
        const one = { page: { totalItems: 1, orders: [{ id: mine.id }] } };
        const none = { page: { totalItems: 0, orders: [] } };
        expect(await orders.listAll(a, 1, 20)).toMatchObject(one);
        expect(await orders.listBranch(a, inA.outlet, 1, 20)).toMatchObject(one);
        expect(await orders.listBranch(a, inB.outlet, 1, 20)).toMatchObject(none);
        expect(await orders.listOwn(lanInA, 1, 20)).toMatchObject(one);
        expect(await orders.listOwn({ ...lanInA, customerId: lanInB.customerId }, 1, 20)).toMatchObject(none);
        expect(await orders.detail(a, mine.id)).toMatchObject({ order: { id: mine.id } });
        expect(await orders.detail(a, theirs.id)).toEqual(kind("order_not_found"));
        expect(await orders.detail(lanInA, theirs.id)).toEqual(kind("order_not_found"));
        expect(await orders.detail({ ...lanInA, customerId: lanInB.customerId }, theirs.id)).toEqual(kind("order_not_found"));
    });

    it("rejects every order command on another shop and changes nothing", async () => {
        const paid = await placed(lanInB, inB);
        await pay(paid.id);
        const open = await placed(lanInB, inB);
        const lapsed = await placed(lanInB, inB);
        await lapse(lapsed);
        const before = [await snapshot(a.storeId), await snapshot(b.storeId)];
        const manager: V2AccessContext = { ...a, grants: [{ roleCode: "BRANCH_MANAGER",
            scope: { type: "branch", branchId: inA.outlet }, permissions: ["order.manage.branch", "order.read.branch"] }] };
        for (const staff of [a, manager]) {
            expect(await confirmation.confirm(staff, paid.id)).toEqual(kind("order_not_found"));
            expect(await cancellation.cancel(staff, open.id, "x")).toEqual(kind("order_not_found"));
            expect(await orders.detail(staff, open.id)).toEqual(kind("order_not_found"));
        }

        // The repositories hold the same line without the service in front of them.
        const command = { branchId: eid(inB.outlet), actorAccountId: eid(a.accountId) };
        await expect(new SequelizeOrderConfirmationV2Repository(persistence).confirm(a, { ...command, orderId: eid(paid.id) }))
            .rejects.toThrow("Order confirmation branch changed.");
        await expect(new SequelizeOrderCancellationV2Repository(persistence).cancel(a, { ...command, orderId: eid(open.id), reason: "x" }))
            .rejects.toThrow("Order cancellation branch changed.");
        expect(await reserve.reserveOrderItem(a, { orderItemId: open.item, idempotencyKey: randomUUID(),
            expiresAt: new Date(Date.now() + 60_000) })).toEqual(kind("order_item_not_reservable"));
        const missing = kind("reservation_not_found");
        expect(await new InventoryReservationConfirmationV2Service({ repository: holds }).confirm(a, paid.hold)).toEqual(missing);
        expect(await new InventoryReservationReleaseV2Service({ repository: holds }).releaseCancelled(a, open.hold)).toEqual(missing);
        expect(await consume.consume(a, paid.hold, randomUUID())).toEqual(missing);
        expect(await expiry.expireCandidate(a, eid(lapsed.hold))).toEqual(kind("skipped"));
        await db.transaction(async (transaction) => {
            const claims = new SequelizeVoucherClaimV2Repository(persistence, transaction);
            const uses = new SequelizeVoucherTransitionV2Repository(persistence, transaction);
            expect(await claims.claim(a, { orderId: eid(open.id), code })).toEqual(kind("order_not_eligible"));
            expect(await uses.transition(a, { orderId: eid(open.id), action: "release" })).toEqual(kind("redemption_not_found"));
        });
        expect([await snapshot(a.storeId), await snapshot(b.storeId)]).toEqual(before);
    });

    it("claims only a voucher of the shop of the order", async () => {
        const onlyInB = `ONLY-B-${suffix}`;
        await addVoucher(b.storeId, onlyInB, 50);
        const order = await placed(lanInA, inA, { voucherCode: null });
        await db.transaction(async (transaction) => {
            expect(await new SequelizeVoucherClaimV2Repository(persistence, transaction)
                .claim(a, { orderId: eid(order.id), code: onlyInB })).toEqual(kind("voucher_not_eligible"));
        });
        expect(await count("voucher_redemptions", a.storeId)).toBe(0);
    });

    it("releases lapsed holds of every shop with one worker", async () => {
        const late = [await placed(lanInA, inA), await placed(lanInB, inB)];
        for (const order of late) await lapse(order);
        const kept = await placed(lanInA, inA);
        // Start after the holds that other test files may have left behind.
        const start = eid(BigInt(late[0]!.hold) - 1n);
        const seen: unknown[] = [];
        const worker = new InventoryReservationExpiryV2Worker({ repository: {
            findNextCandidate: (afterId) => expiry.findNextCandidate(afterId ?? start),
            expireCandidate: (scope, id) => { seen.push([scope.storeId, id]); return expiry.expireCandidate(scope, id); },
        } });
        expect([await worker.runOnce(), await worker.runOnce(), await worker.runOnce()]).toEqual([true, true, false]);
        expect(seen).toEqual([[a.storeId, late[0]!.hold], [b.storeId, late[1]!.hold]]);
        expect(await Promise.all([...late, kept].map(holdStatus))).toEqual(["expired", "expired", "active"]);
    });

    it("keeps one customer profile per shop", async () => {
        const changed = phone();
        expect(await profiles.updateOwnProfile(lanInA, { phone: changed, fullName: "Lan Mây" })).toMatchObject(kind("updated"));
        expect(await profiles.getOwnProfile(lanInA)).toMatchObject({ profile: { phone: changed, fullName: "Lan Mây" } });
        expect(await profiles.getOwnProfile(lanInB)).toMatchObject({ profile: { phone: lanPhones.b, fullName: "Lan" } });
        const mixed = { ...lanInA, customerId: lanInB.customerId };
        expect(await profiles.getOwnProfile(mixed)).toEqual(kind("customer_profile_required"));
        expect(await profiles.updateOwnProfile(mixed, { phone: phone() })).toEqual(kind("customer_profile_required"));
        expect(await profiles.getOwnProfile(lanInB)).toMatchObject({ profile: { phone: lanPhones.b } });
    });

    it("signs customers up and in for one shop", async () => {
        const password = "lan-password";
        expect(await auth.login(a, { emailOrPhone: lanPhones.a, password })).toMatchObject({ customerId: lanInA.customerId });
        expect(await auth.login(b, { emailOrPhone: lanPhones.b, password })).toMatchObject({ customerId: lanInB.customerId });
        expect(await auth.login(a, { emailOrPhone: lanPhones.b, password })).toEqual(kind("invalid_credentials"));

        const email = `${randomUUID()}@example.test`;
        const joined = await auth.register(a, { email, phone: phone(), username: `mai-${randomUUID().slice(0, 8)}`, password });
        expect(joined).toMatchObject(kind("registered"));
        expect(await rows("SELECT store_id AS \"storeId\" FROM customers WHERE id = ?", [need(joined, "customerId")]))
            .toEqual([{ storeId: a.storeId }]);
        expect(await auth.login(a, { emailOrPhone: email, password })).toMatchObject(kind("authenticated"));
        expect(await auth.login(b, { emailOrPhone: email, password })).toEqual(kind("invalid_credentials"));
    });

    it("serves only happyshop on the routes that name no shop", async () => {
        const order = await placed(lanInB, inB);
        const own = `OWN-${randomUUID().slice(0, 8).toUpperCase()}`;
        await addVoucher(happyshop.storeId, own, 5);
        const before = await snapshot(b.storeId);
        const codes = (await request(app).get("/voucher/read").expect(200)).body.DT.map((voucher: { code: string }) => voucher.code);
        expect(codes).toContain(own);
        expect(codes).not.toContain(code);

        const buyer = { email: `${randomUUID()}@example.test`, phone: phone(), username: `hoa-${randomUUID().slice(0, 8)}`, password: "hoa-password-123" };
        const joined = (await request(app).post("/register").send(buyer).expect(200)).body.DT;
        expect(await rows("SELECT store_id AS \"storeId\" FROM customers WHERE id = ?", [joined.customerId]))
            .toEqual([{ storeId: happyshop.storeId }]);
        const { token } = (await request(app).post("/login").send({ emailOrPhone: buyer.email, password: buyer.password }).expect(200)).body.DT;
        await request(app).post("/login").send({ emailOrPhone: lanPhones.b, password: "lan-password" }).expect(401);

        const customer = (test: request.Test) => test.set("Authorization", `Bearer ${token}`);
        await customer(request(app).post("/cart/add")).send({ id: inB.product, sizeId: size, quantity: 1 }).expect(404);
        const staff = (test: request.Test) => test.set("Authorization", platformAdmin);
        await staff(request(app).get(`/order/${order.id}`)).expect(404);
        await staff(request(app).post(`/order/${order.id}/confirm`)).expect(404);
        await staff(request(app).post(`/order/${order.id}/cancel`)).send({ reason: "x" }).expect(404);
        expect(await snapshot(b.storeId)).toEqual(before);
    });

    it("answers 503 when the shop of a public route cannot be found", async () => {
        const store = async (): Promise<never> => { throw new Error("database details"); };
        const broken = express();
        broken.use(express.json());
        broken.use(createVoucherDirectoryV2Router(vouchers, store));
        broken.use(createIdentityV2Routes({ customerAuth: auth, profiles, contexts, store, auth: pass, loginRateLimit: pass,
            emailVerificationRequired: false, backofficeAuth: {} as BackofficeAuthV2Service, passwords: {} as AccountPasswordV2Service }));
        expect((await request(broken).get("/voucher/read").expect(503)).body).toEqual({ EM: "Voucher directory unavailable", EC: -1, DT: null });
        const email = `${randomUUID()}@example.test`;
        expect((await request(broken).post("/register").send({ email, phone: phone(), username: "mai", password: "mai-password-123" })
            .expect(503)).body).toEqual({ EM: "Registration unavailable", EC: -1, DT: null });
        expect((await request(broken).post("/login").send({ emailOrPhone: lanPhones.a, password: "lan-password" })
            .expect(503)).body).toEqual({ EM: "Authentication unavailable", EC: -1, DT: null });
        expect(await rows("SELECT id FROM accounts WHERE email = ?", [email])).toEqual([]);
    });
});
