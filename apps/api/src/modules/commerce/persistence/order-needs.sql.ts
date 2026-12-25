import type { OrderNeed } from "../application/order-query-v2.service.js";

/** The most urgent first. An order shows one of them. */
export const NEEDS_BY_URGENCY: readonly OrderNeed[] = ["refund", "exception", "payment", "overdue", "confirm", "prepare"];

/** Payments the shop still holds the money of. */
const HELD = `FROM payments p WHERE p.store_id = o.store_id AND p.status = 'completed' AND p.provider = 'vnpay'
    AND NOT EXISTS (SELECT 1 FROM refunds r WHERE r.store_id = p.store_id AND r.payment_id = p.id AND r.status = 'completed')`;

/**
 * What somebody of the shop has to do for the order `o` now, or null. An order that the customer is still paying for,
 * or that waits for them at the counter, needs nobody. VNPay closes its page after 15 minutes, so an hour is far too long.
 */
export const orderNeedSql = `CASE
    WHEN o.status = 'completed' THEN NULL
    WHEN o.status = 'cancelled' THEN CASE WHEN EXISTS (SELECT 1 ${HELD} AND p.order_id = o.id) THEN 'refund' END
    WHEN EXISTS (SELECT 1 FROM refunds r JOIN payments p ON p.store_id = r.store_id AND p.id = r.payment_id
        WHERE r.store_id = o.store_id AND p.order_id = o.id AND r.status IN ('pending', 'processing')) THEN 'refund'
    WHEN o.fulfillment_status = 'exception' THEN 'exception'
    WHEN EXISTS (SELECT 1 FROM payments p WHERE p.store_id = o.store_id AND p.order_id = o.id AND p.status IN ('pending', 'processing')
        AND p.created_at < statement_timestamp() - INTERVAL '1 HOUR') THEN 'payment'
    WHEN o.fulfillment_type <> 'store_pickup' THEN NULL
    WHEN o.status = 'pending' THEN CASE WHEN o.payment_mode IS DISTINCT FROM 'vnpay' OR EXISTS (SELECT 1 ${HELD} AND p.order_id = o.id) THEN 'confirm' END
    WHEN o.pickup_due_at < statement_timestamp() THEN 'overdue'
    WHEN o.fulfillment_status IN ('unfulfilled', 'preparing') THEN 'prepare'
END`;

/** Every order within `scope` that may need something. It never reads the orders that are over, which grow for ever. */
export const waitingOrdersSql = (scope: string): string => `(SELECT o.id, ${orderNeedSql} AS need FROM orders o WHERE o.status IN ('pending', 'confirmed') AND ${scope}
    UNION ALL SELECT o.id, 'refund' FROM orders o WHERE o.status = 'cancelled' AND ${scope} AND EXISTS (SELECT 1 ${HELD} AND p.order_id = o.id))`;
