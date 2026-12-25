import { reportDependencyFailure } from "../../../observability/dependency-failure.js";
import type { OrderQueryV2Service, OrderSummary } from "../../commerce/application/order-query-v2.service.js";
import type { V2AccessContext } from "../../identity-access/application/access-context.js";
import type { StoreScope } from "../../stores/application/store-scope.js";
import { serializeMoney, type EntityId } from "../../../shared/contracts/database-scalars.js";
import { vnPayPaymentExpiresAt } from "./vnpay-payment-expiry.js";
import { hasUnresolvedVnPayFailure } from "./vnpay-payment-outcome.js";

export type PaymentStatus = "unpaid" | "pending" | "partially_paid" | "paid" | "refunded";
export type PaymentStateRows = {
    payments: { status: string; amount: string; provider?: string; merchantReference?: string; createdAt?: Date | string | null; definitiveFailure?: unknown }[];
    refunds: { status: string; amount: string }[];
};
export type PaymentRecovery = { action: "pay" | "wait" | "none" }
    | { action: "resume"; requestKey: string; expiresAt: string };
export interface PaymentStatusRepository { read: (scope: StoreScope, orderId: EntityId) => Promise<PaymentStateRows> }
const scaled = (amount: string) => BigInt(serializeMoney(amount).replace(".", ""));
const money = (amount: bigint) => serializeMoney(`${amount / 10000n}.${(amount % 10000n).toString().padStart(4, "0")}`);

/** Advisory recovery data never authorizes a mutation: reserve rechecks ownership, locks and holds. */
const recoveryFor = (context: V2AccessContext, order: OrderSummary, rows: PaymentStateRows,
    paid: bigint, now: Date): PaymentRecovery => {
    if (!context.customerId || context.customerId !== order.customerId || order.channel !== "online"
        || order.status !== "pending" || order.fulfillmentStatus !== "unfulfilled" || (order.paymentMode ?? "vnpay") !== "vnpay") return { action: "none" };
    if (rows.refunds.some(refund => refund.status === "completed")) return { action: "none" };
    if (rows.refunds.some(refund => !["failed", "cancelled"].includes(refund.status))) return { action: "wait" };
    if (rows.payments.some(hasUnresolvedVnPayFailure)) return { action: "wait" };
    const pending = rows.payments.filter(payment => ["pending", "processing"].includes(payment.status));
    const remaining = scaled(order.totalAmount) - paid;
    if (pending.length === 0) return { action: remaining > 0n ? "pay" : "none" };
    const payment = pending[0];
    if (pending.length !== 1 || payment.status !== "pending" || payment.provider !== "vnpay"
        || remaining <= 0n || scaled(payment.amount) !== remaining || !payment.createdAt) return { action: "wait" };
    const prefix = `vnpay:${order.id}:`;
    const requestKey = payment.merchantReference?.startsWith(prefix) ? payment.merchantReference.slice(prefix.length) : "";
    if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/.test(requestKey)) return { action: "wait" };
    try {
        const expiresAt = vnPayPaymentExpiresAt(payment.createdAt);
        if (expiresAt.getTime() <= now.getTime()) return { action: "wait" };
        return { action: "resume", requestKey, expiresAt: expiresAt.toISOString() };
    } catch { return { action: "wait" }; }
};

/** URL callbacks are hints only. Reads use current order ownership and persisted payment facts. */
export class PaymentStatusV2Service {
    constructor(private readonly dependencies: {
        orders: Pick<OrderQueryV2Service, "detail">; repository: PaymentStatusRepository; now?: () => Date;
    }) {}

    async read(context: V2AccessContext, orderId: unknown) {
        const result = await this.dependencies.orders.detail(context, orderId);
        if (result.kind !== "order") return result;
        try {
            const { payments, refunds } = await this.dependencies.repository.read(context, result.order.id);
            const paid = payments.reduce((sum, payment) => sum + (payment.status === "completed" ? scaled(payment.amount) : 0n), 0n);
            const refunded = refunds.reduce((sum, refund) => sum + (refund.status === "completed" ? scaled(refund.amount) : 0n), 0n);
            if (refunded > paid) return { kind: "order_unavailable" as const };
            const pending = payments.some(payment => ["pending", "processing"].includes(payment.status) || hasUnresolvedVnPayFailure(payment))
                || refunds.some(refund => !["completed", "failed", "cancelled"].includes(refund.status));
            const paymentStatus: PaymentStatus = pending ? "pending" : refunded > 0n ? "refunded"
                : paid >= scaled(result.order.totalAmount) ? "paid" : paid > 0n ? "partially_paid" : "unpaid";
            return { kind: "status" as const, status: { orderId: result.order.id,
                totalAmount: result.order.totalAmount, amountPaid: money(paid - refunded), paymentStatus,
                recovery: recoveryFor(context, result.order, { payments, refunds }, paid,
                    this.dependencies.now?.() ?? new Date()) } };
        } catch (error) { reportDependencyFailure("payment.payment-status", error); return { kind: "order_unavailable" as const }; }
    }
}
