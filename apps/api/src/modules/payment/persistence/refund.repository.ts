import { QueryTypes, UniqueConstraintError, type Transaction } from "sequelize";
import type { V2Persistence } from "../../../database/v2/persistence.js";
import { retryV2Transaction } from "../../../database/v2/transaction-retry.js";
import { violatedUniqueConstraint } from "../../../database/v2/unique-violation.js";
import { serializeDatabaseEntityId, serializeMoney, type EntityId } from "../../../shared/contracts/database-scalars.js";
import { RequestProblem } from "../../../shared/http/data-endpoint.js";
import { LockedOrder } from "../../commerce/persistence/order-lifecycle.repository.js";
import type { StoreScope } from "../../stores/application/store-scope.js";
import type { PaymentRecord, Refund, RefundRepository } from "../application/refund.service.js";

type RefundRow = Omit<Refund, "createdAt" | "completedAt"> & { createdAt: Date; completedAt: Date | null };
type PaymentRow = Omit<PaymentRecord, "createdAt" | "paidAt" | "refunds"> & { createdAt: Date; paidAt: Date | null };
const refundColumns = `r.id, r.payment_id AS "paymentId", r.status, r.amount, r.reason, r.provider_refund_id AS reference,
    r.created_at AS "createdAt", r.completed_at AS "completedAt"`;
const refuse = (code: string) => new RequestProblem(409, code);
const time = (value: Date) => new Date(value).toISOString();
const toRefund = (row: RefundRow): Refund => ({ ...row, id: serializeDatabaseEntityId(row.id), paymentId: serializeDatabaseEntityId(row.paymentId),
    amount: serializeMoney(row.amount), createdAt: time(row.createdAt), completedAt: row.completedAt && time(row.completedAt) });

/** Every change holds the lock of the order, like the steps of the order, so a refund never runs beside a handover. */
export class SequelizeRefundRepository implements RefundRepository {
    constructor(private readonly persistence: V2Persistence) {}

    async findBranch({ storeId }: StoreScope, orderId: EntityId): Promise<EntityId | null> {
        const [row] = await this.read<{ branchId: unknown }>(`SELECT fulfillment_branch_id AS "branchId" FROM orders WHERE store_id = ? AND id = ?`, [storeId, orderId]);
        return row ? serializeDatabaseEntityId(row.branchId) : null;
    }

    async paymentsOf({ storeId }: StoreScope, orderId: EntityId): Promise<PaymentRecord[]> {
        const payments = await this.read<PaymentRow>(`SELECT id, provider, status, amount, provider_transaction_id AS "transactionId",
                created_at AS "createdAt", paid_at AS "paidAt" FROM payments WHERE store_id = ? AND order_id = ? ORDER BY id`, [storeId, orderId]);
        const refunds = (await this.read<RefundRow>(`SELECT ${refundColumns} FROM refunds r JOIN payments p ON p.store_id = r.store_id AND p.id = r.payment_id
            WHERE r.store_id = ? AND p.order_id = ? ORDER BY r.id`, [storeId, orderId])).map(toRefund);
        return payments.map((row) => ({ ...row, id: serializeDatabaseEntityId(row.id), amount: serializeMoney(row.amount), createdAt: time(row.createdAt),
            paidAt: row.paidAt && time(row.paidAt), refunds: refunds.filter(({ paymentId }) => paymentId === serializeDatabaseEntityId(row.id)) }));
    }

    open(scope: StoreScope, { paymentId, reason, actorAccountId }: { paymentId: EntityId; reason: string; actorAccountId: EntityId }): Promise<Refund> {
        const { storeId } = scope;
        return this.underLock(scope, "SELECT order_id AS id FROM payments WHERE store_id = ? AND id = ?", paymentId, "PAYMENT_NOT_FOUND", async (order, transaction) => {
            const [payment] = await this.read<{ provider: string; status: string; amount: string }>(
                "SELECT provider, status, amount FROM payments WHERE store_id = ? AND id = ?", [storeId, paymentId], transaction);
            const refunds = await this.read<RefundRow>(`SELECT ${refundColumns} FROM refunds r WHERE r.store_id = ? AND r.payment_id = ? ORDER BY r.id`,
                [storeId, paymentId], transaction);
            const waiting = refunds.find(({ status }) => status === "pending" || status === "processing");
            if (waiting) return toRefund(waiting);
            // Goods that left the shop come back as a return, which is not part of this.
            if (order.is("completed/fulfilled")) throw refuse("ORDER_ALREADY_HANDED_OVER");
            if (payment!.provider !== "vnpay" || payment!.status !== "completed" || refunds.some(({ status }) => status === "completed")) throw refuse("PAYMENT_NOT_REFUNDABLE");
            const [created] = await this.read<RefundRow>(
                `INSERT INTO refunds AS r (store_id, payment_id, idempotency_key, amount, status, reason, requested_by_account_id, approved_by_account_id, created_at, updated_at)
                 VALUES (?, ?, ?, ?, 'pending', ?, ?, ?, statement_timestamp(), statement_timestamp()) RETURNING ${refundColumns}`,
                [storeId, paymentId, `refund:${paymentId}:${refunds.length + 1}`, payment!.amount, reason, actorAccountId, actorAccountId], transaction);
            await order.stop(actorAccountId, reason);
            return toRefund(created!);
        });
    }

    async complete(scope: StoreScope, { refundId, reference, actorAccountId }: { refundId: EntityId; reference: string; actorAccountId: EntityId }): Promise<Refund> {
        try {
            return await this.change(scope, refundId, async (refund, order, transaction) => {
                if (refund.status === "completed" && refund.reference === reference) return refund;
                if (refund.status !== "pending" && refund.status !== "processing") throw refuse("REFUND_CLOSED");
                const [done] = await this.read<RefundRow>(`UPDATE refunds AS r SET status = 'completed', provider_refund_id = ?, processed_by_account_id = ?,
                        completed_at = statement_timestamp(), updated_at = statement_timestamp() WHERE r.store_id = ? AND r.id = ? RETURNING ${refundColumns}`,
                [reference, actorAccountId, scope.storeId, refundId], transaction);
                const after = await LockedOrder.load(this.persistence, transaction, scope, order.id);
                if (!after.is("cancelled/cancelled") && after.keepsNoMoney) await after.cancel(actorAccountId, refund.reason, "released");
                return toRefund(done!);
            });
        } catch (error) {
            if (error instanceof UniqueConstraintError && violatedUniqueConstraint(error) === "uq_refund_store_reference") throw refuse("REFERENCE_USED");
            throw error;
        }
    }

    /** The order stays stopped until somebody takes it further. */
    cancel(scope: StoreScope, { refundId }: { refundId: EntityId }): Promise<Refund> {
        return this.change(scope, refundId, async (refund, _order, transaction) => {
            if (refund.status === "cancelled") return refund;
            if (refund.status !== "pending") throw refuse("REFUND_CLOSED");
            const [done] = await this.read<RefundRow>(`UPDATE refunds AS r SET status = 'cancelled', updated_at = statement_timestamp()
                WHERE r.store_id = ? AND r.id = ? RETURNING ${refundColumns}`, [scope.storeId, refundId], transaction);
            return toRefund(done!);
        });
    }

    private change(scope: StoreScope, refundId: EntityId, work: (refund: Refund, order: LockedOrder, transaction: Transaction) => Promise<Refund>): Promise<Refund> {
        return this.underLock(scope, `SELECT p.order_id AS id FROM refunds r JOIN payments p ON p.store_id = r.store_id AND p.id = r.payment_id
            WHERE r.store_id = ? AND r.id = ?`, refundId, "REFUND_NOT_FOUND", async (order, transaction) => {
            const [refund] = await this.read<RefundRow>(`SELECT ${refundColumns} FROM refunds r WHERE r.store_id = ? AND r.id = ?`, [scope.storeId, refundId], transaction);
            return work(toRefund(refund!), order, transaction);
        });
    }

    /** `orderOf` finds the order of the thing. Neither ever moves to another order, so it is safe to read before the lock. */
    private underLock<T>(scope: StoreScope, orderOf: string, id: EntityId, missing: string,
        work: (order: LockedOrder, transaction: Transaction) => Promise<T>): Promise<T> {
        return retryV2Transaction(() => this.persistence.inTransaction(async (transaction) => {
            const [found] = await this.read<{ id: unknown }>(orderOf, [scope.storeId, id], transaction);
            if (!found) throw new RequestProblem(404, missing);
            return work(await LockedOrder.load(this.persistence, transaction, scope, serializeDatabaseEntityId(found.id)), transaction);
        }));
    }

    private read<T extends object>(sql: string, replacements: unknown[], transaction?: Transaction): Promise<T[]> {
        return this.persistence.sequelize.query<T>(sql, { replacements, transaction, type: QueryTypes.SELECT });
    }
}
