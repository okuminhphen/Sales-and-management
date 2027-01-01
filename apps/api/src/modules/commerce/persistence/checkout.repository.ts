import { insertedId } from "../../../database/v2/inserted-id.js";
import { randomUUID } from "node:crypto";
import { QueryTypes, UniqueConstraintError, type Transaction } from "sequelize";
import { notifyOrder } from "../../communication-ai/persistence/order-notification.js";
import type { V2Persistence } from "../../../database/v2/persistence.js";
import { retryV2Transaction } from "../../../database/v2/transaction-retry.js";
import { violatedUniqueConstraint } from "../../../database/v2/unique-violation.js";
import { isSellablePrice } from "../../catalog/application/product-spec.js";
import { ScalarContractError, serializeDatabaseEntityId, type EntityId, type Money } from "../../../shared/contracts/database-scalars.js";
import { InventoryReservationV2Service } from "../../inventory-transfer/application/inventory-reservation-v2.service.js";
import { SequelizeInventoryReservationV2Repository } from "../../inventory-transfer/persistence/inventory-reservation-v2.repository.js";
import type { StoreScope } from "../../stores/application/store-scope.js";
import { invalidInput, RequestProblem } from "../../../shared/http/data-endpoint.js";
import { variantChoicesSql } from "../../catalog/persistence/variant-choices.sql.js";
import type { Buyer, OrderInput, PickupChoice, PricedLine, Prices, QuoteInput } from "../application/checkout.contract.js";
import { outOfStock, type CheckoutRepository, type NewOrder } from "../application/checkout.service.js";
import { newOrderCode } from "../application/order-code.js";
import { allocateOrderDiscountV2, roundCatalogUnitPriceV2 } from "../application/order-pricing-v2.js";
import { SequelizeVoucherClaimV2Repository } from "./voucher-claim-v2.repository.js";
import { VoucherTerms } from "./voucher-terms.js";

/** Somebody who pays at the counter holds goods for free, so one customer can only wait for this many orders. */
const MAX_WAITING_ORDERS = 3;

type PlacedOrder = { id: unknown; accountId: unknown; customerId: unknown; branchId: unknown; channel: string; fulfillmentType: string;
    recipientName: string | null; recipientPhone: string | null; paymentMode: string | null };
type SoldProduct = { variantId: unknown; productId: unknown; sku: string; productName: string; optionsText: string; price: string; imagesText: string | null };
type SoldLine = PricedLine & { product: SoldProduct };
type CartItemRow = { id: unknown; variantId: unknown; quantity: number };
const sameId = (actual: unknown, expected: EntityId): boolean =>
    actual !== null && serializeDatabaseEntityId(actual) === expected;

/** Rolls the whole order back, and names the SKUs that ran out. */
class SoldOut extends Error {
    constructor(readonly variants: readonly EntityId[]) { super("sold_out"); }
}
const voucherRefused = (code: string) => new RequestProblem(409, "VOUCHER_NOT_ELIGIBLE", [{ path: ["voucherCode"], code }]);
const marks = (values: readonly unknown[]) => values.map(() => "?").join(", ");

/** Owns the outer transaction; no provider calls or HTTP side effects occur under row locks. */
export class SequelizeCheckoutRepository implements CheckoutRepository {
    constructor(private readonly persistence: V2Persistence) {}

    async price(scope: StoreScope, buyer: Buyer, input: QuoteInput): Promise<Prices> {
        const { lines, ...amounts } = await this.readPrices(scope, buyer, input);
        return { ...amounts, lines: lines.map(({ product: _, ...line }) => line) };
    }

    async pickupChoices(scope: StoreScope, items: QuoteInput["items"]): Promise<PickupChoice[]> {
        const sql = this.persistence.sequelize;
        const wanted = items.map(({ variantId }) => variantId);
        const [branches, stock] = await Promise.all([
            sql.query<{ id: unknown; name: string; address: string }>(
                "SELECT id, name, address FROM branches WHERE store_id = ? AND pickup_enabled ORDER BY name, id",
                { replacements: [scope.storeId], type: QueryTypes.SELECT }),
            sql.query<{ branchId: unknown; variantId: unknown; available: string }>(
                `SELECT i.branch_id AS "branchId", i.product_variant_id AS "variantId",
                    i.stock - COALESCE((SELECT sum(r.quantity) FROM inventory_reservations r
                        WHERE r.store_id = i.store_id AND r.inventory_id = i.id AND r.status = 'active'), 0) AS available
                 FROM inventories i WHERE i.store_id = ? AND i.product_variant_id IN (${marks(wanted)})`,
                { replacements: [scope.storeId, ...wanted], type: QueryTypes.SELECT }),
        ]);
        const available = new Map(stock.map((row) => [`${row.branchId}:${row.variantId}`, Number(row.available)]));
        return branches.map((branch) => ({ id: serializeDatabaseEntityId(branch.id), name: branch.name, address: branch.address,
            missing: items.filter(({ variantId, quantity }) => (available.get(`${branch.id}:${variantId}`) ?? 0) < quantity).map(({ variantId }) => variantId) }));
    }

    async findPlaced(scope: StoreScope, order: OrderInput & Buyer, transaction?: Transaction): Promise<EntityId | null> {
        const sql = this.persistence.sequelize;
        const [placed] = await sql.query<PlacedOrder>(
            `SELECT id, created_by_account_id AS "accountId", customer_id AS "customerId", fulfillment_branch_id AS "branchId", channel,
                    fulfillment_type AS "fulfillmentType", customer_name AS "recipientName", customer_phone AS "recipientPhone", payment_mode AS "paymentMode"
             FROM orders WHERE checkout_key = ? AND store_id = ?`,
            { replacements: [order.checkoutKey, scope.storeId], transaction, type: QueryTypes.SELECT });
        if (!placed) return null;
        const id = serializeDatabaseEntityId(placed.id);
        const [items, [redemption]] = await Promise.all([
            sql.query<{ variantId: unknown; quantity: number }>(
                `SELECT product_variant_id AS "variantId", quantity FROM order_items WHERE store_id = ? AND order_id = ?`,
                { replacements: [scope.storeId, id], transaction, type: QueryTypes.SELECT }),
            sql.query<{ code: string }>("SELECT voucher_code_snapshot AS code FROM voucher_redemptions WHERE store_id = ? AND order_id = ?",
                { replacements: [scope.storeId, id], transaction, type: QueryTypes.SELECT }),
        ]);
        const bought = new Map(items.map((item) => [String(item.variantId), Number(item.quantity)]));
        const same = sameId(placed.accountId, order.accountId) && sameId(placed.customerId, order.customerId) && sameId(placed.branchId, order.branchId)
            && placed.channel === "online" && placed.fulfillmentType === "store_pickup" && placed.paymentMode === order.paymentMode
            && placed.recipientName === order.recipientName && placed.recipientPhone === order.recipientPhone
            && bought.size === order.items.length && order.items.every(({ variantId, quantity }) => bought.get(variantId) === quantity)
            && (redemption?.code.toUpperCase() ?? null) === order.voucherCode;
        if (!same) throw new RequestProblem(409, "CHECKOUT_KEY_REUSED");
        return id;
    }

    async place(scope: StoreScope, order: NewOrder, accept: (prices: Prices) => void): Promise<EntityId> {
        // Every order locks its stock in the same order, whatever order the browser sent.
        const input = { ...order, items: [...order.items].sort((a, b) => BigInt(a.variantId) < BigInt(b.variantId) ? -1 : 1) };
        const run = () => retryV2Transaction(() => this.persistence.inTransaction((transaction) => this.placeLocked(scope, input, accept, transaction)));
        try {
            // Two orders of a shop hardly ever draw the same code. The second one then draws again.
            return await run().catch((error: unknown) => {
                if (error instanceof UniqueConstraintError && violatedUniqueConstraint(error) === "uq_orders_code") return run();
                throw error;
            });
        } catch (error) {
            // Somebody else already uses this key.
            const winner = (error as { parent?: { code?: string } })?.parent?.code === "23505" ? await this.findPlaced(scope, order) : null;
            if (winner) return winner;
            if (error instanceof SoldOut) throw outOfStock(order.items, error.variants);
            throw error;
        }
    }

    /** Reads what the goods cost now. Within a transaction the voucher stays locked until the order has it. */
    private async readPrices(scope: StoreScope, buyer: Buyer, { items, voucherCode, branchId }: QuoteInput,
        transaction?: Transaction): Promise<Omit<Prices, "lines"> & { lines: SoldLine[] }> {
        const products = await this.persistence.sequelize.query<SoldProduct>(
            `SELECT pv.id AS "variantId", p.id AS "productId", pv.sku, p.name AS "productName",
                    CAST(${variantChoicesSql("pv")} AS TEXT) AS "optionsText",
                    COALESCE(pv.price_override, p.base_price) AS price, CAST(p.images AS TEXT) AS "imagesText"
             FROM product_variants pv JOIN products p ON p.store_id = pv.store_id AND p.id = pv.product_id
             WHERE pv.id IN (${marks(items)}) AND pv.store_id = ? AND pv.status = 'active' AND p.status = 'active'`,
            { replacements: [...items.map(({ variantId }) => variantId), scope.storeId], transaction, type: QueryTypes.SELECT });
        // Old catalog rows may predate the whole-dong sale price guard.
        const sold = new Map(products.filter(product => isSellablePrice(product.price)).map((product) => [serializeDatabaseEntityId(product.variantId), product]));
        const gone = items.flatMap(({ variantId }, index) => sold.has(variantId) ? [] : [{ path: ["items", index], code: "unavailable" }]);
        if (gone.length > 0) throw new RequestProblem(409, "PRODUCT_UNAVAILABLE", gone);
        const priced = items.map(({ variantId, quantity }) => ({ unitPrice: sold.get(variantId)!.price, quantity }));
        let subtotalAmount: Money;
        try {
            ({ subtotalAmount } = allocateOrderDiscountV2(priced, "0.0000"));
        } catch (error) {
            if (error instanceof ScalarContractError && error.code === "MONEY_OUT_OF_RANGE") {
                throw invalidInput([{ path: ["items"], code: "amount_out_of_range" }]);
            }
            throw error;
        }
        let discount = "0.0000";
        let voucherUpdatedAt: string | undefined;
        if (voucherCode !== null) {
            const terms = new VoucherTerms(this.persistence, transaction);
            const voucher = await terms.find(scope, voucherCode);
            voucherUpdatedAt = voucher?.updatedAt.toISOString();
            const applied = await terms.apply(scope, voucher,
                { subtotalAmount, channel: "online", branchId, customerId: buyer.customerId });
            if ("refusal" in applied) throw voucherRefused(applied.refusal);
            discount = applied.discountAmount;
        }
        const { lines, ...amounts } = allocateOrderDiscountV2(priced, discount);
        return { ...amounts, voucherUpdatedAt, lines: items.map(({ variantId, quantity }, index) => {
            const product = sold.get(variantId)!;
            return { variantId, quantity, unitPrice: roundCatalogUnitPriceV2(product.price), ...lines[index]!, product };
        }) };
    }

    private async placeLocked(scope: StoreScope, input: NewOrder, accept: (prices: Prices) => void, transaction: Transaction): Promise<EntityId> {
        const sql = this.persistence.sequelize;
        const customer = await sql.query<{ id: unknown }>(
            `SELECT c.id FROM customers c JOIN accounts a ON a.id = c.account_id
             WHERE c.id = ? AND c.store_id = ? AND a.id = ? AND c.status = 'active' AND a.status = 'active' FOR UPDATE`,
            { replacements: [input.customerId, scope.storeId, input.accountId], transaction, type: QueryTypes.SELECT },
        );
        if (!customer[0]) throw new RequestProblem(403, "CUSTOMER_PROFILE_REQUIRED");
        // The first of two equal requests may have finished while this one waited, and taken the last voucher with it.
        const twin = await this.findPlaced(scope, input, transaction);
        if (twin) return twin;
        const branch = await sql.query<{ id: unknown }>("SELECT id FROM branches WHERE id = ? AND store_id = ? AND pickup_enabled",
            { replacements: [input.branchId, scope.storeId], transaction, type: QueryTypes.SELECT });
        if (!branch[0]) throw new RequestProblem(409, "BRANCH_UNAVAILABLE");
        const { lines, ...amounts } = await this.readPrices(scope, input, input, transaction);
        accept({ lines, ...amounts });
        if (input.paymentMode !== "vnpay") await this.checkWaitingOrders(scope, input.customerId, transaction);
        const createdId = insertedId(await sql.query(
            `INSERT INTO orders (store_id, code, checkout_key, customer_id, fulfillment_branch_id,
                created_by_account_id, channel, fulfillment_type, fulfillment_status, status, payment_mode,
                currency, subtotal_amount, discount_amount, shipping_fee, total_amount,
                customer_name, customer_phone, placed_at, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, 'online', 'store_pickup', 'unfulfilled', 'pending', ?,
                'VND', ?, ?, '0.0000', ?, ?, ?, statement_timestamp(), statement_timestamp(), statement_timestamp()) RETURNING id`,
            { replacements: [scope.storeId, newOrderCode(), input.checkoutKey, input.customerId, input.branchId, input.accountId, input.paymentMode,
                amounts.subtotalAmount, amounts.discountAmount, amounts.totalAmount,
                input.recipientName, input.recipientPhone], transaction, type: QueryTypes.INSERT },
        ));
        const orderId = serializeDatabaseEntityId(createdId);
        const itemIds = new Map<EntityId, EntityId>();
        for (const { product, ...item } of lines) {
            const itemId = insertedId(await sql.query(
                `INSERT INTO order_items (store_id, order_id, product_id, product_variant_id, sku_snapshot,
                    product_name_snapshot, options_snapshot, image_snapshot, unit_price,
                    discount_amount, quantity, line_total, created_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, statement_timestamp()) RETURNING id`,
                { replacements: [scope.storeId, orderId, product.productId, item.variantId, product.sku,
                    // A JSON document is one SQL scalar, not an expanded array replacement.
                    product.productName, product.optionsText, product.imagesText,
                    item.unitPrice, item.discountAmount, item.quantity, item.lineTotal], transaction, type: QueryTypes.INSERT },
            ));
            itemIds.set(item.variantId, serializeDatabaseEntityId(itemId));
        }
        await sql.query(
            `INSERT INTO order_status_history (store_id, order_id, from_status, to_status,
                from_fulfillment_status, to_fulfillment_status, changed_by_account_id, changed_at)
             VALUES (?, ?, NULL, 'pending', NULL, 'unfulfilled', ?, statement_timestamp())`,
            { replacements: [scope.storeId, orderId, input.accountId], transaction },
        );
        if (input.voucherCode !== null) {
            const claim = await new SequelizeVoucherClaimV2Repository(this.persistence, transaction)
                .claim(scope, { orderId, code: input.voucherCode });
            // The terms were read under the same lock, so nothing can refuse the code here.
            if (claim.kind === "voucher_not_eligible") throw voucherRefused("not_usable");
            if (claim.kind !== "claimed") throw new Error(`Voucher claim failed: ${claim.kind}`);
        }

        // The reservation primitive owns inventory/hold locking. Discover inventory IDs
        // first so multiple item checkouts acquire inventory rows in ascending ID order.
        const inventoryRows = await sql.query<{ id: unknown; variantId: unknown }>(
            `SELECT id, product_variant_id AS "variantId" FROM inventories
             WHERE store_id = ? AND branch_id = ? AND product_variant_id IN (${marks(input.items)}) ORDER BY id ASC`,
            { replacements: [scope.storeId, input.branchId, ...input.items.map((item) => item.variantId)],
                transaction, type: QueryTypes.SELECT },
        );
        const stocked = new Set(inventoryRows.map((row) => serializeDatabaseEntityId(row.variantId)));
        if (stocked.size !== input.items.length) throw new SoldOut(input.items.map(({ variantId }) => variantId).filter((id) => !stocked.has(id)));
        const reservation = new InventoryReservationV2Service({ repository:
            new SequelizeInventoryReservationV2Repository(this.persistence, transaction) });
        for (const inventory of inventoryRows) {
            const variantId = serializeDatabaseEntityId(inventory.variantId);
            const itemId = itemIds.get(variantId);
            if (!itemId) throw new Error("Inventory variant does not match checkout item.");
            const hold = await reservation.reserveOrderItem(scope, { orderItemId: itemId,
                idempotencyKey: `${input.checkoutKey}:item:${itemId}`, expiresAt: input.holdUntil });
            if (hold.kind === "insufficient_stock") throw new SoldOut([variantId]);
            if (hold.kind !== "reserved") throw new Error(`Checkout hold failed: ${hold.kind}`);
        }
        await this.consumePurchasedCartItems(scope, input, transaction);
        if (input.paymentMode !== "vnpay") await notifyOrder(this.persistence, transaction, scope, orderId, { action: "placed" });
        await sql.query(
            `INSERT INTO outbox_events (store_id, event_id, event_type, aggregate_type, aggregate_id,
                payload, occurred_at, created_at, updated_at)
             VALUES (?, ?, 'commerce.order.created', 'order', ?, ?, statement_timestamp(),
                statement_timestamp(), statement_timestamp())`,
            { replacements: [scope.storeId, randomUUID(), orderId, JSON.stringify({ orderId, customerId: input.customerId,
                branchId: input.branchId, channel: "online", fulfillmentType: "store_pickup", paymentMode: input.paymentMode })], transaction },
        );
        return orderId;
    }

    private async checkWaitingOrders(scope: StoreScope, customerId: EntityId, transaction: Transaction): Promise<void> {
        const [row] = await this.persistence.sequelize.query<{ total: string }>(
            `SELECT count(*) AS total FROM orders o WHERE o.store_id = ? AND o.customer_id = ? AND o.status = 'pending' AND o.payment_mode IN ('cash_pickup', 'none')
                AND EXISTS (SELECT 1 FROM order_items oi JOIN inventory_reservations r ON r.store_id = oi.store_id AND r.order_item_id = oi.id
                    WHERE oi.store_id = o.store_id AND oi.order_id = o.id AND r.status = 'active' AND r.expires_at > statement_timestamp())`,
            { replacements: [scope.storeId, customerId], transaction, type: QueryTypes.SELECT });
        if (Number(row!.total) >= MAX_WAITING_ORDERS) throw new RequestProblem(409, "TOO_MANY_OPEN_ORDERS");
    }

    /** A cart is optional at checkout. Serialize with cart mutations and leave additions/other lines intact. */
    private async consumePurchasedCartItems(scope: StoreScope, input: NewOrder, transaction: Transaction): Promise<void> {
        const sql = this.persistence.sequelize;
        const carts = await sql.query<{ id: unknown }>(
            "SELECT id FROM carts WHERE store_id = ? AND customer_id = ? FOR UPDATE",
            { replacements: [scope.storeId, input.customerId], transaction, type: QueryTypes.SELECT },
        );
        if (!carts[0]) return;
        const cartId = serializeDatabaseEntityId(carts[0].id);
        const cartItems = await sql.query<CartItemRow>(
            `SELECT id, product_variant_id AS "variantId", quantity FROM cart_items
             WHERE store_id = ? AND cart_id = ? AND product_variant_id IN (${marks(input.items)}) ORDER BY id ASC FOR UPDATE`,
            { replacements: [scope.storeId, cartId, ...input.items.map((item) => item.variantId)], transaction, type: QueryTypes.SELECT },
        );
        const purchased = new Map(input.items.map((item) => [item.variantId, item.quantity]));
        for (const item of cartItems) {
            const quantity = purchased.get(serializeDatabaseEntityId(item.variantId));
            if (!quantity) continue;
            if (!Number.isSafeInteger(item.quantity) || item.quantity <= 0) throw new Error("Invalid cart quantity.");
            const itemId = serializeDatabaseEntityId(item.id);
            if (item.quantity <= quantity) {
                await sql.query("DELETE FROM cart_items WHERE store_id = ? AND id = ? AND cart_id = ?",
                    { replacements: [scope.storeId, itemId, cartId], transaction });
            } else {
                await sql.query("UPDATE cart_items SET quantity = ?, updated_at = statement_timestamp() WHERE store_id = ? AND id = ? AND cart_id = ?",
                    { replacements: [item.quantity - quantity, scope.storeId, itemId, cartId], transaction });
            }
        }
    }
}
