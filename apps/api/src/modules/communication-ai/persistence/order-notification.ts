import type { Transaction } from "sequelize";
import type { V2Persistence } from "../../../database/v2/persistence.js";
import type { EntityId } from "../../../shared/contracts/database-scalars.js";
import type { StoreScope } from "../../stores/application/store-scope.js";

const titles = {
    placed: "Đơn hàng mới",
    paid: "Đơn hàng mới",
    confirm: "Shop đã xác nhận đơn",
    ready: "Đơn đã sẵn sàng, mời bạn đến nhận",
    cancel: "Shop đã hủy đơn",
    expire: "Đơn tự hủy do hết hạn giữ hàng",
    handover: "Đã bàn giao đơn",
};

// UNION also folds multiple grants and an owner who works in the shop into one account.
// Revoking a role removes its account_roles row. Scope and permission must match on the same grant.
const shopRecipients = `
    SELECT s.owner_account_id AS account_id
    UNION
    SELECT e.account_id FROM employees e
    JOIN account_roles ar ON ar.store_id = e.store_id AND ar.account_id = e.account_id
    JOIN role_permissions rp ON rp.role_id = ar.role_id
    JOIN permissions p ON p.id = rp.permission_id
    WHERE e.store_id = o.store_id AND e.status = 'active' AND (
        (ar.scope_type = 'branch' AND ar.branch_id = o.fulfillment_branch_id AND p.code = 'order.read.branch')
        OR (ar.scope_type = 'store' AND p.code = 'order.read.global'))
    UNION
    SELECT ar.account_id FROM account_roles ar JOIN roles r ON r.id = ar.role_id
    WHERE s.owner_account_id IS NULL AND ar.store_id IS NULL AND ar.scope_type = 'global' AND r.code = 'SUPER_ADMIN'`;

const buyerRecipient = `
    SELECT c.account_id FROM customers c
    WHERE c.store_id = o.store_id AND c.id = o.customer_id AND c.status = 'active'`;

// The callback holds the order lock and has just completed this payment. Even two different
// attempts can only cross the total once. A late payment on a cancelled order needs a refund.
const firstSettlement = `
    AND o.status = 'pending' AND COALESCE(o.payment_mode, 'vnpay') = 'vnpay'
    AND (SELECT sum(p.amount) >= o.total_amount
            AND COALESCE(sum(p.amount) FILTER (WHERE p.id <> :paymentId), 0) < o.total_amount
         FROM payments p WHERE p.store_id = o.store_id AND p.order_id = o.id AND p.status = 'completed')`;

type OrderEvent = { action: "paid"; paymentId: EntityId } | { action: Exclude<keyof typeof titles, "paid"> };

/** Called only inside the transaction that created the order or changed its state under lock. */
export async function notifyOrder(persistence: V2Persistence, transaction: Transaction, scope: StoreScope, orderId: EntityId, event: OrderEvent) {
    const shop = event.action === "placed" || event.action === "paid";
    await persistence.sequelize.query(`
        INSERT INTO notifications (store_id, recipient_account_id, type, title, content, data, created_at)
        SELECT o.store_id, a.id, :type, :title,
            'Đơn ' || o.code || ' · ' || b.name || ' · ' || replace(to_char(o.total_amount, 'FM999,999,999,999,990'), ',', '.') || ' ₫'
            || CASE WHEN :ready AND o.pickup_due_at IS NOT NULL
                    THEN ' · Hạn nhận ' || to_char(o.pickup_due_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM/YYYY')
                    ELSE '' END,
            jsonb_build_object('orderId', o.id::text), statement_timestamp()
        FROM orders o
        JOIN stores s ON s.id = o.store_id
        JOIN branches b ON b.store_id = o.store_id AND b.id = o.fulfillment_branch_id
        CROSS JOIN LATERAL (${shop ? shopRecipients : buyerRecipient}) recipient
        JOIN accounts a ON a.id = recipient.account_id AND a.status = 'active'
        WHERE o.store_id = :storeId AND o.id = :orderId
            ${event.action === "paid" ? firstSettlement : ""}`,
    { transaction, replacements: { storeId: scope.storeId, orderId, type: shop ? "order_new" : "order_updated",
        title: titles[event.action], ready: event.action === "ready", paymentId: event.action === "paid" ? event.paymentId : null } });
}
