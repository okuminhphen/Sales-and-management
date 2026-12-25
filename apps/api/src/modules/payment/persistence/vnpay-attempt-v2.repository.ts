import { insertedId } from "../../../database/v2/inserted-id.js";
import { QueryTypes, type Transaction } from "sequelize";
import type { V2Persistence } from "../../../database/v2/persistence.js";
import { retryV2Transaction } from "../../../database/v2/transaction-retry.js";
import { serializeDatabaseEntityId, serializeMoney, type Money } from "../../../shared/contracts/database-scalars.js";
import type { StoreScope } from "../../stores/application/store-scope.js";
import { hasUnresolvedVnPayFailure } from "../application/vnpay-payment-outcome.js";
import type {
    ReserveVnPayAttempt, VnPayAttemptV2Repository, VnPayAttemptV2Result,
} from "../application/vnpay-attempt-v2.service.js";

type OrderRow = { customerId: unknown | null; branchId: unknown; channel: string; status: string;
    fulfillmentStatus: string; totalAmount: string; paymentMode: string | null };
type PaymentRow = { id: unknown; merchantReference: string; amount: string; status: string;
    provider: string; methodId: unknown; configId: string | null; createdAt: Date | string; definitiveFailure?: unknown };
const scaled = (value: string): bigint => BigInt(serializeMoney(value).replace(".", ""));
const moneyFromScaled = (value: bigint): Money => {
    const digits = value.toString().padStart(5, "0");
    return serializeMoney(`${digits.slice(0, -4)}.${digits.slice(-4)}`);
};
const serializeCreatedAt = (value: Date | string): Date => {
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) throw new TypeError("Payment created_at is invalid.");
    return date;
};

/** Owns order -> payment locks and commits the intent before any provider call. */
export class SequelizeVnPayAttemptV2Repository implements VnPayAttemptV2Repository {
    constructor(private readonly persistence: V2Persistence) {}

    reserve(scope: StoreScope, input: ReserveVnPayAttempt): Promise<VnPayAttemptV2Result> {
        return retryV2Transaction(() => this.persistence.inTransaction((transaction) =>
            this.reserveLocked(scope, input, transaction)));
    }

    private async reserveLocked(scope: StoreScope, input: ReserveVnPayAttempt,
        transaction: Transaction): Promise<VnPayAttemptV2Result> {
        const sql = this.persistence.sequelize;
        const order = (await sql.query<OrderRow>(
            `SELECT customer_id AS "customerId", fulfillment_branch_id AS "branchId", channel, status,
                    fulfillment_status AS "fulfillmentStatus", total_amount AS "totalAmount", payment_mode AS "paymentMode"
             FROM orders WHERE id = ? AND store_id = ? FOR UPDATE`,
            { replacements: [input.orderId, scope.storeId], transaction, type: QueryTypes.SELECT },
        ))[0];
        if (!order || order.customerId === null
            || serializeDatabaseEntityId(order.customerId) !== input.customerId || order.channel !== "online") {
            return { kind: "forbidden" };
        }
        // Somebody who chose to pay at the counter cannot also pay here.
        if (order.status !== "pending" || order.fulfillmentStatus !== "unfulfilled" || (order.paymentMode ?? "vnpay") !== "vnpay") {
            return { kind: "order_not_payable" };
        }
        const method = (await sql.query<{ id: unknown; isActive: boolean | number | string }>(
            "SELECT id, is_active AS \"isActive\" FROM payment_methods WHERE code = 'VNPAY' FOR SHARE",
            { transaction, type: QueryTypes.SELECT },
        ))[0];
        if (!method) return { kind: "payment_unavailable" };
        const methodId = serializeDatabaseEntityId(method.id);
        const merchantReference = `vnpay:${input.orderId}:${input.requestKey}`;
        const payments = await sql.query<PaymentRow>(
            `SELECT id, payment_method_id AS "methodId", provider, merchant_reference AS "merchantReference",
                    amount, status, created_at AS "createdAt", payment_config_id AS "configId",
                    EXISTS (SELECT 1 FROM payment_events e WHERE e.store_id = payments.store_id AND e.payment_id = payments.id
                        AND e.provider = 'vnpay' AND e.event_type = 'vnpay.payment.failed.definitive'
                        AND e.verified_at IS NOT NULL AND e.processed_at IS NOT NULL) AS "definitiveFailure"
             FROM payments WHERE payments.store_id = ? AND order_id = ? ORDER BY id ASC FOR UPDATE`,
            { replacements: [scope.storeId, input.orderId], transaction, type: QueryTypes.SELECT },
        );
        const refunds = await sql.query<{ status: string }>(
            `SELECT r.status FROM refunds r JOIN payments p ON p.store_id = r.store_id AND p.id = r.payment_id
             WHERE r.store_id = ? AND p.order_id = ? ORDER BY r.id ASC FOR UPDATE`,
            { replacements: [scope.storeId, input.orderId], transaction, type: QueryTypes.SELECT },
        );
        if (refunds.some(refund => refund.status === "completed")) return { kind: "order_not_payable" };
        if (refunds.some(refund => !["failed", "cancelled"].includes(refund.status))) {
            return { kind: "payment_in_progress" };
        }
        const total = scaled(order.totalAmount);
        const paid = payments.reduce((sum, payment) => sum +
            (payment.status === "completed" ? scaled(payment.amount) : 0n), 0n);
        const pending = payments.filter(payment => ["pending", "processing"].includes(payment.status));
        const remaining = total - paid;
        if (payments.some(hasUnresolvedVnPayFailure)) return { kind: "payment_in_progress" };
        const existing = payments.find((payment) => payment.merchantReference === merchantReference);
        if (existing) {
            if (existing.provider !== "vnpay" || serializeDatabaseEntityId(existing.methodId) !== methodId) {
                return { kind: "payment_unavailable" };
            }
            // Recovery must not re-sign an allocation invalidated by another payment or order adjustment.
            if (existing.status === "pending" && (pending.length !== 1 || remaining <= 0n
                || scaled(existing.amount) !== remaining)) return { kind: "payment_in_progress" };
            if (existing.status === "failed" || existing.status === "cancelled") {
                if (pending.length > 0) return { kind: "payment_in_progress" };
                if (remaining <= 0n) return { kind: "order_not_payable" };
            }
            return { kind: "replayed", paymentId: serializeDatabaseEntityId(existing.id), merchantReference,
                amount: serializeMoney(existing.amount), status: existing.status as Extract<VnPayAttemptV2Result,
                    { kind: "created" | "replayed" }>["status"], createdAt: serializeCreatedAt(existing.createdAt),
                configId: existing.configId === null ? null : serializeDatabaseEntityId(existing.configId) };
        }
        if (!input.merchant || !(method.isActive === true || method.isActive === 1 || method.isActive === "1")) {
            return { kind: "payment_unavailable" };
        }
        // Never allocate a second attempt while any provider outcome remains uncertain, even for a partial amount.
        if (pending.length > 0) return { kind: "payment_in_progress" };
        if (remaining <= 0n) return { kind: "order_not_payable" };
        if (remaining % 10_000n !== 0n) return { kind: "payment_unavailable" };
        if (!await this.hasPayableHolds(scope, input.orderId, serializeDatabaseEntityId(order.branchId), transaction)) {
            return { kind: "order_not_payable" };
        }
        const amount = moneyFromScaled(remaining);
        const id = insertedId(await sql.query(
            `INSERT INTO payments (store_id, order_id, payment_method_id, collected_by_account_id,
                provider, merchant_reference, amount, payment_config_id, status, next_check_at, created_at, updated_at)
             VALUES (?, ?, ?, NULL, 'vnpay', ?, ?, ?, 'pending', statement_timestamp() + INTERVAL '17 MINUTE', statement_timestamp(), statement_timestamp()) RETURNING id`,
            { replacements: [scope.storeId, input.orderId, methodId, merchantReference, amount, input.merchant.configId],
                transaction, type: QueryTypes.INSERT },
        ));
        const created = (await sql.query<{ createdAt: Date | string }>(
            "SELECT created_at AS \"createdAt\" FROM payments WHERE store_id = ? AND id = ? FOR SHARE",
            { replacements: [scope.storeId, id], transaction, type: QueryTypes.SELECT },
        ))[0];
        if (!created) throw new Error("Created VNPay attempt could not be read.");
        return { kind: "created", paymentId: serializeDatabaseEntityId(id), merchantReference,
            amount, status: "pending", createdAt: serializeCreatedAt(created.createdAt), configId: input.merchant.configId };
    }

    private async hasPayableHolds(scope: StoreScope, orderId: string, branchId: string, transaction: Transaction): Promise<boolean> {
        const sql = this.persistence.sequelize;
        const items = await sql.query<{ id: unknown; variantId: unknown | null; quantity: number }>(
            `SELECT id, product_variant_id AS "variantId", quantity FROM order_items
             WHERE store_id = ? AND order_id = ? ORDER BY id ASC FOR UPDATE`,
            { replacements: [scope.storeId, orderId], transaction, type: QueryTypes.SELECT },
        );
        if (items.length === 0 || items.some((item) => item.variantId === null
            || !Number.isSafeInteger(item.quantity) || item.quantity <= 0)) return false;
        const variantIds = items.map((item) => serializeDatabaseEntityId(item.variantId));
        const inventoryRows = await sql.query<{ id: unknown; variantId: unknown }>(
            `SELECT id, product_variant_id AS "variantId" FROM inventories
             WHERE store_id = ? AND branch_id = ? AND product_variant_id IN (${variantIds.map(() => "?").join(", ")})
             ORDER BY id ASC FOR UPDATE`,
            { replacements: [scope.storeId, branchId, ...variantIds], transaction, type: QueryTypes.SELECT },
        );
        const inventoryByVariant = new Map(inventoryRows.map((row) =>
            [serializeDatabaseEntityId(row.variantId), serializeDatabaseEntityId(row.id)]));
        if (inventoryByVariant.size !== new Set(variantIds).size) return false;
        const itemIds = items.map((item) => serializeDatabaseEntityId(item.id));
        const holds = await sql.query<{ itemId: unknown; inventoryId: unknown; quantity: number;
            status: string; confirmedAt: Date | null; expiresAt: Date | null; unexpired: boolean }>(
            `SELECT order_item_id AS "itemId", inventory_id AS "inventoryId", quantity, status,
                    confirmed_at AS "confirmedAt", expires_at AS "expiresAt",
                    (expires_at > CURRENT_TIMESTAMP(3)) AS unexpired
             FROM inventory_reservations WHERE store_id = ? AND order_item_id IN (${itemIds.map(() => "?").join(", ")})
             ORDER BY inventory_id ASC, id ASC FOR UPDATE`,
            { replacements: [scope.storeId, ...itemIds], transaction, type: QueryTypes.SELECT },
        );
        if (holds.length !== items.length) return false;
        const holdByItem = new Map(holds.map((hold) => [serializeDatabaseEntityId(hold.itemId), hold]));
        return holdByItem.size === items.length && items.every((item) => {
            const hold = holdByItem.get(serializeDatabaseEntityId(item.id));
            const expectedInventoryId = inventoryByVariant.get(serializeDatabaseEntityId(item.variantId));
            return hold !== undefined && expectedInventoryId !== undefined
                && serializeDatabaseEntityId(hold.inventoryId) === expectedInventoryId
                && hold.quantity === item.quantity && hold.status === "active"
                && hold.confirmedAt === null && hold.expiresAt !== null
                && hold.unexpired === true;
        });
    }
}
