import { randomUUID } from "node:crypto";
import { QueryTypes, type Transaction } from "sequelize";
import { notifyOrder } from "../../communication-ai/persistence/order-notification.js";
import type { V2Persistence } from "../../../database/v2/persistence.js";
import { retryV2Transaction } from "../../../database/v2/transaction-retry.js";
import { serializeDatabaseEntityId, serializeMoney, type EntityId, type Money } from "../../../shared/contracts/database-scalars.js";
import { RequestProblem } from "../../../shared/http/data-endpoint.js";
import { SequelizeInventoryReservationV2Repository } from "../../inventory-transfer/persistence/inventory-reservation-v2.repository.js";
import { hasUnresolvedVnPayFailure } from "../../payment/application/vnpay-payment-outcome.js";
import type { StoreScope } from "../../stores/application/store-scope.js";
import type { PaymentMode } from "../application/checkout.contract.js";
import type { LifecycleCommand, OrderLifecycleRepository, OrderProgress, OrderTarget } from "../application/order-lifecycle.service.js";
import { SequelizeVoucherTransitionV2Repository } from "./voucher-transition-v2.repository.js";

type OrderRow = { branchId: unknown; status: string; fulfillmentStatus: string; fulfillmentType: string; paymentMode: PaymentMode | null;
    totalAmount: string; discountAmount: string; pickupDueAt: Date | null };
type PaymentRow = { amount: string; status: string; provider: string; definitiveFailure: unknown };
type RefundRow = { amount: string; status: string };
type HoldRow = { id: unknown; itemId: unknown; status: string; confirmed: boolean; late: boolean };

const refuse = (code: string) => new RequestProblem(409, code);
const units = (amount: string) => BigInt(serializeMoney(amount).replace(".", ""));
const total = (rows: readonly { amount: string; status: string }[]) =>
    rows.reduce((sum, { amount, status }) => sum + (status === "completed" ? units(amount) : 0n), 0n);
const PICKUP_HOURS = 48;
const EVENTS = { confirm: "commerce.order.confirmed", ready: "commerce.order.ready",
    handover: "commerce.order.completed", cancel: "commerce.order.cancelled", exception: "commerce.order.exception" } as const;

/**
 * One order with everything that decides what may happen to it. It is locked as order -> voucher -> payments -> refunds,
 * and stock follows, the same way round as checkout and payment callbacks. Nothing else changes a hold without the order lock.
 */
export class LockedOrder {
    private constructor(private readonly persistence: V2Persistence, private readonly transaction: Transaction, private readonly scope: StoreScope,
        readonly id: EntityId, readonly row: OrderRow, private readonly payments: PaymentRow[], private readonly refunds: RefundRow[],
        readonly holds: HoldRow[], private readonly lines: number) {}

    static async load(persistence: V2Persistence, transaction: Transaction, scope: StoreScope, id: EntityId): Promise<LockedOrder> {
        const read = <T extends object>(sql: string) => persistence.sequelize.query<T>(sql,
            { replacements: [scope.storeId, id], transaction, type: QueryTypes.SELECT });
        const [order] = await read<OrderRow>(
            `SELECT fulfillment_branch_id AS "branchId", status, fulfillment_status AS "fulfillmentStatus", fulfillment_type AS "fulfillmentType",
                    payment_mode AS "paymentMode", total_amount AS "totalAmount", discount_amount AS "discountAmount", pickup_due_at AS "pickupDueAt"
             FROM orders WHERE store_id = ? AND id = ? FOR UPDATE`);
        if (!order) throw new Error("The order disappeared.");
        await read(`SELECT v.id FROM vouchers v JOIN voucher_redemptions r ON r.store_id = v.store_id AND r.voucher_id = v.id
            WHERE v.store_id = ? AND r.order_id = ? FOR UPDATE OF v`);
        const payments = await read<PaymentRow>(
            `SELECT amount, status, provider,
                    EXISTS (SELECT 1 FROM payment_events e WHERE e.store_id = payments.store_id AND e.payment_id = payments.id
                        AND e.provider = 'vnpay' AND e.event_type = 'vnpay.payment.failed.definitive'
                        AND e.verified_at IS NOT NULL AND e.processed_at IS NOT NULL) AS "definitiveFailure"
             FROM payments WHERE payments.store_id = ? AND order_id = ? ORDER BY id FOR UPDATE`);
        const refunds = await read<RefundRow>(`SELECT r.amount, r.status FROM refunds r JOIN payments p ON p.store_id = r.store_id AND p.id = r.payment_id
            WHERE r.store_id = ? AND p.order_id = ? ORDER BY r.id FOR UPDATE OF r`);
        const holds = await read<HoldRow>(
            `SELECT r.id, r.order_item_id AS "itemId", r.status, r.confirmed_at IS NOT NULL AND r.expires_at IS NULL AS confirmed,
                    COALESCE(r.expires_at <= CURRENT_TIMESTAMP(3), FALSE) AS late
             FROM inventory_reservations r JOIN order_items i ON i.store_id = r.store_id AND i.id = r.order_item_id
             WHERE r.store_id = ? AND i.order_id = ? ORDER BY r.inventory_id, r.id`);
        const [{ lines }] = await read<{ lines: string }>("SELECT count(*) AS lines FROM order_items WHERE store_id = ? AND order_id = ?") as [{ lines: string }];
        return new LockedOrder(persistence, transaction, scope, id, order, payments, refunds, holds, Number(lines));
    }

    /** Some money may still move without anybody here asking for it. */
    private get unclear(): boolean {
        return this.payments.some((payment) => ["pending", "processing"].includes(payment.status) || hasUnresolvedVnPayFailure(payment))
            || this.refunds.some(({ status }) => !["completed", "failed", "cancelled"].includes(status));
    }
    /** What the shop holds of the customer's money now. */
    private get kept(): bigint { return total(this.payments) - total(this.refunds); }

    get keepsNoMoney(): boolean { return !this.unclear && this.kept === 0n; }
    /** Money of the customer is here and nothing about it is open, so stopping the order makes sense. */
    get holdsMoney(): boolean { return !this.unclear && this.kept > 0n; }
    /** No payment ever went through, so nothing has to be looked at or given back. */
    get neverPaid(): boolean { return !this.unclear && total(this.payments) === 0n; }
    /** Paid as agreed for a step before the handover. Cash is only paid at the handover itself. */
    get settled(): boolean {
        return !this.unclear && (this.row.paymentMode === "cash_pickup" ? this.kept === 0n : this.kept >= units(this.row.totalAmount));
    }
    get free(): boolean { return units(this.row.totalAmount) === 0n; }
    /** What staff must count before they hand the goods over. */
    get cashDue(): Money | null {
        return this.row.paymentMode === "cash_pickup" && !this.free ? serializeMoney(this.row.totalAmount) : null;
    }
    /** Every line has its own hold, and `good` is true of each. */
    holdsAre(good: (hold: HoldRow) => boolean): boolean {
        return this.lines > 0 && new Set(this.holds.map(({ itemId }) => String(itemId))).size === this.lines && this.holds.every(good);
    }
    is(...states: string[]): boolean { return states.includes(`${this.row.status}/${this.row.fulfillmentStatus}`); }

    get progress(): OrderProgress {
        const { status, fulfillmentStatus, pickupDueAt } = this.row;
        return { id: this.id, status, fulfillmentStatus, pickupDueAt: pickupDueAt ? new Date(pickupDueAt).toISOString() : null };
    }

    private write(sql: string, replacements: unknown[]) {
        return this.persistence.sequelize.query(sql, { replacements, transaction: this.transaction });
    }
    private get stock() { return new SequelizeInventoryReservationV2Repository(this.persistence, this.transaction); }

    /** Changes the state, and writes down who did it and what others may want to know. `extra` sets more columns. */
    private async move(action: keyof typeof EVENTS, status: string, fulfillmentStatus: string, actor: EntityId | null,
        { extra = "", values = [], note = null }: { extra?: string; values?: unknown[]; note?: string | null } = {}): Promise<void> {
        const { status: fromStatus, fulfillmentStatus: fromFulfillment, branchId } = this.row;
        await this.write(`UPDATE orders SET status = ?, fulfillment_status = ?, ${extra} updated_at = statement_timestamp() WHERE store_id = ? AND id = ?`,
            [status, fulfillmentStatus, ...values, this.scope.storeId, this.id]);
        const [now] = await this.persistence.sequelize.query<{ pickupDueAt: Date | null }>(
            `SELECT pickup_due_at AS "pickupDueAt" FROM orders WHERE store_id = ? AND id = ?`,
            { replacements: [this.scope.storeId, this.id], transaction: this.transaction, type: QueryTypes.SELECT });
        Object.assign(this.row, { status, fulfillmentStatus, pickupDueAt: now!.pickupDueAt });
        if (action !== "exception") {
            await notifyOrder(this.persistence, this.transaction, this.scope, this.id,
                { action: action === "cancel" && actor === null ? "expire" : action });
        }
        await this.write(`INSERT INTO order_status_history (store_id, order_id, from_status, to_status, from_fulfillment_status, to_fulfillment_status,
                changed_by_account_id, note, changed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, statement_timestamp())`,
        [this.scope.storeId, this.id, fromStatus, status, fromFulfillment, fulfillmentStatus, actor, note]);
        await this.write(`INSERT INTO outbox_events (store_id, event_id, event_type, aggregate_type, aggregate_id, payload, occurred_at, created_at, updated_at)
             VALUES (?, ?, ?, 'order', ?, ?, statement_timestamp(), statement_timestamp(), statement_timestamp())`,
        [this.scope.storeId, randomUUID(), EVENTS[action], this.id, JSON.stringify({ orderId: this.id, branchId: serializeDatabaseEntityId(branchId) })]);
    }

    private async voucher(action: "redeem" | "release"): Promise<void> {
        const { kind } = await new SequelizeVoucherTransitionV2Repository(this.persistence, this.transaction).transition(this.scope, { orderId: this.id, action });
        const none = kind === "redemption_not_found" && units(this.row.discountAmount) === 0n;
        if (!none && !["redeemed", "released", "replayed"].includes(kind)) throw new Error(`The voucher of an order did not follow it: ${kind}`);
    }

    async confirm(actor: EntityId): Promise<void> {
        await this.move("confirm", "confirmed", "preparing", actor, { extra: `pickup_due_at = statement_timestamp() + INTERVAL '${PICKUP_HOURS} HOUR',` });
        // A voucher is used up when the order is paid, and these two are only paid when they are handed over.
        if (this.row.paymentMode === null || this.row.paymentMode === "vnpay") await this.voucher("redeem");
        for (const { id } of this.holds) {
            const { kind } = await this.stock.confirmOrderReservation(this.scope, serializeDatabaseEntityId(id));
            if (kind === "reservation_expired") throw refuse("HOLD_EXPIRED");
            if (kind !== "confirmed") throw new Error(`The hold of an order was not confirmed: ${kind}`);
        }
    }

    ready(actor: EntityId): Promise<void> {
        return this.move("ready", "confirmed", "ready_for_pickup", actor,
            { extra: `pickup_due_at = COALESCE(pickup_due_at, statement_timestamp() + INTERVAL '${PICKUP_HOURS} HOUR'),` });
    }

    /** The goods cannot be handed over, and the money has to go back or somebody has to find a way. `status` says where it stopped. */
    async stop(actor: EntityId, reason: string): Promise<void> {
        if (this.row.fulfillmentStatus === "exception" || this.row.status === "cancelled") return;
        await this.move("exception", this.row.status, "exception", actor, { note: reason });
    }

    async handOver(actor: EntityId): Promise<void> {
        const cash = this.cashDue;
        await this.move("handover", "completed", "fulfilled", actor, { extra: "fulfilled_at = statement_timestamp()," });
        if (cash) {
            // The reference comes from the order and is unique, so an order cannot be paid in cash twice whatever goes wrong here.
            await this.write(`INSERT INTO payments (store_id, order_id, payment_method_id, collected_by_account_id, provider, merchant_reference, amount,
                    status, paid_at, created_at, updated_at)
                 VALUES (?, ?, (SELECT id FROM payment_methods WHERE code = 'CASH'), ?, 'cash', ?, ?,
                    'completed', statement_timestamp(), statement_timestamp(), statement_timestamp())`,
            [this.scope.storeId, this.id, actor, `CASH-${this.scope.storeId}-${this.id}`, cash]);
        }
        await this.voucher("redeem");
        for (const { id } of this.holds) {
            const { kind } = await this.stock.consumeOrderReservation(this.scope, serializeDatabaseEntityId(id), `order-handover:${String(id)}`, actor);
            if (kind !== "consumed") throw new Error(`The goods of an order did not leave the stock: ${kind}`);
        }
    }

    /** Gives back the goods and the voucher. Nobody did it when the time ran out. */
    async cancel(actor: EntityId | null, reason: string, holdsBecome: "released" | "expired"): Promise<void> {
        if (this.holds.some(({ status }) => status === "consumed")) throw new Error("An order that is still open has goods that already left.");
        await this.move("cancel", "cancelled", "cancelled", actor, { note: reason, values: [actor, reason],
            extra: "cancelled_at = statement_timestamp(), cancelled_by_account_id = ?, cancellation_reason = ?," });
        await this.voucher("release");
        for (const { id, status } of this.holds) {
            if (status !== "active") continue;
            const { kind } = await this.stock.releaseCancelledOrderReservation(this.scope, serializeDatabaseEntityId(id), holdsBecome);
            if (kind === "payment_unresolved") throw refuse("PAYMENT_UNRESOLVED");
            if (kind !== "released") throw new Error(`The goods of a cancelled order were not given back: ${kind}`);
        }
    }
}

/** What each step asks of the order, and the state in which it has been done already. */
const steps: { [A in LifecycleCommand["action"]]: { done: string[]; from: string[];
    take: (order: LockedOrder, actor: EntityId, command: Extract<LifecycleCommand, { action: A }>) => Promise<void> } } = {
    confirm: {
        done: ["confirmed/preparing", "confirmed/unfulfilled"], from: ["pending/unfulfilled", "pending/exception"],
        take: async (order, actor) => {
            if (!order.settled) throw refuse("PAYMENT_NOT_SETTLED");
            // Money that came in time keeps the goods. Without money the deadline is the deadline.
            const mayBeLate = order.row.paymentMode === null || order.row.paymentMode === "vnpay";
            if (!order.holdsAre(({ status, late }) => status === "active" && (mayBeLate || !late))) throw refuse("HOLD_EXPIRED");
            await order.confirm(actor);
        },
    },
    ready: {
        done: ["confirmed/ready_for_pickup"], from: ["confirmed/preparing", "confirmed/unfulfilled", "confirmed/exception"],
        take: async (order, actor) => {
            if (!order.settled) throw refuse("PAYMENT_NOT_SETTLED");
            if (!order.holdsAre(({ status, confirmed }) => status === "active" && confirmed)) throw refuse("HOLD_EXPIRED");
            await order.ready(actor);
        },
    },
    handover: {
        done: ["completed/fulfilled"], from: ["confirmed/ready_for_pickup"],
        take: async (order, actor, { cashReceived }) => {
            if (!order.settled) throw refuse("PAYMENT_NOT_SETTLED");
            if (!order.holdsAre(({ status, confirmed }) => status === "active" && confirmed)) throw refuse("HOLD_EXPIRED");
            if ((cashReceived === null ? null : serializeMoney(cashReceived)) !== order.cashDue) throw refuse("CASH_AMOUNT_MISMATCH");
            await order.handOver(actor);
        },
    },
    exception: {
        done: ["pending/exception", "confirmed/exception"],
        from: ["pending/unfulfilled", "confirmed/unfulfilled", "confirmed/preparing", "confirmed/ready_for_pickup"],
        take: async (order, actor, { reason }) => {
            if (!order.holdsMoney) throw refuse(order.neverPaid ? "ORDER_NOT_PAID" : "PAYMENT_UNRESOLVED");
            await order.stop(actor, reason);
        },
    },
    cancel: {
        done: ["cancelled/cancelled"],
        from: ["pending/unfulfilled", "pending/exception", "confirmed/unfulfilled", "confirmed/preparing", "confirmed/ready_for_pickup", "confirmed/exception"],
        take: async (order, actor, { reason }) => {
            if (!order.keepsNoMoney) throw refuse("PAYMENT_UNRESOLVED");
            await order.cancel(actor, reason, "released");
        },
    },
};

export class SequelizeOrderLifecycleRepository implements OrderLifecycleRepository {
    constructor(private readonly persistence: V2Persistence) {}

    async findBranch(scope: StoreScope, orderId: EntityId): Promise<EntityId | null> {
        const [row] = await this.persistence.sequelize.query<{ branchId: unknown }>(
            `SELECT fulfillment_branch_id AS "branchId" FROM orders WHERE id = ? AND store_id = ?`,
            { replacements: [orderId, scope.storeId], type: QueryTypes.SELECT });
        return row ? serializeDatabaseEntityId(row.branchId) : null;
    }

    run(scope: StoreScope, { orderId, branchId, actorAccountId }: OrderTarget, command: LifecycleCommand): Promise<OrderProgress> {
        return retryV2Transaction(() => this.persistence.inTransaction(async (transaction) => {
            const order = await LockedOrder.load(this.persistence, transaction, scope, orderId);
            // The caller was allowed into this branch and no other.
            if (serializeDatabaseEntityId(order.row.branchId) !== branchId) throw new Error("The branch of an order changed.");
            const { done, from, take } = steps[command.action] as (typeof steps)["cancel"];
            const pickup = order.row.fulfillmentType === "store_pickup";
            if (pickup && order.is(...done)) return order.progress;
            if (!pickup || !order.is(...from)) throw refuse("ORDER_STATE_CHANGED");
            await take(order, actorAccountId, command as Extract<LifecycleCommand, { action: "cancel" }>);
            return order.progress;
        }));
    }
}
