/* every shop: cases a person has to decide on. One read-only statement without customer data. It needs the current schema.
   ops:check raises an alarm when a case with alert = TRUE is not 0. The others are read before a release. */
SELECT code, CAST(count AS TEXT) AS count, alert FROM (VALUES
    (1, 'shops_without_owner', FALSE, (SELECT COUNT(*) FROM stores WHERE owner_account_id IS NULL)),
    (2, 'stock_below_active_holds', TRUE, (SELECT COUNT(*) FROM inventories i WHERE i.stock < (SELECT COALESCE(SUM(h.quantity), 0)
        FROM inventory_reservations h WHERE h.store_id = i.store_id AND h.inventory_id = i.id AND h.status = 'active'))),
    (3, 'holds_past_their_end', TRUE, (SELECT COUNT(*) FROM inventory_reservations WHERE status = 'active'
        AND expires_at < statement_timestamp() - INTERVAL '10 MINUTE')),
    (4, 'holds_of_cancelled_orders', TRUE, (SELECT COUNT(*) FROM inventory_reservations h JOIN order_items i ON i.store_id = h.store_id AND i.id = h.order_item_id
        JOIN orders o ON o.store_id = i.store_id AND o.id = i.order_id WHERE h.status = 'active' AND o.status = 'cancelled')),
    (5, 'vouchers_held_by_cancelled_orders', TRUE, (SELECT COUNT(*) FROM voucher_redemptions v JOIN orders o ON o.store_id = v.store_id AND o.id = v.order_id
        WHERE v.status = 'reserved' AND o.status = 'cancelled')),
    (6, 'payments_unclear_for_an_hour', TRUE, (SELECT COUNT(*) FROM payments WHERE provider = 'vnpay' AND status IN ('pending', 'processing')
        AND created_at < statement_timestamp() - INTERVAL '1 HOUR')),
    (7, 'cancelled_orders_holding_money_for_a_day', TRUE, (SELECT COUNT(*) FROM payments p JOIN orders o ON o.store_id = p.store_id AND o.id = p.order_id
        WHERE p.provider = 'vnpay' AND p.status = 'completed' AND o.status = 'cancelled'
            AND GREATEST(p.paid_at, o.cancelled_at) < statement_timestamp() - INTERVAL '1 DAY' AND NOT EXISTS (SELECT 1 FROM refunds r
            WHERE r.store_id = p.store_id AND r.payment_id = p.id AND r.status = 'completed'))),
    (8, 'refunds_over_the_payment', TRUE, (SELECT COUNT(*) FROM payments p WHERE p.amount < (SELECT COALESCE(SUM(r.amount), 0) FROM refunds r
        WHERE r.store_id = p.store_id AND r.payment_id = p.id AND r.status NOT IN ('failed', 'cancelled')))),
    (9, 'pickup_orders_at_a_warehouse', TRUE, (SELECT COUNT(*) FROM orders o JOIN branches b ON b.store_id = o.store_id AND b.id = o.fulfillment_branch_id
        WHERE o.fulfillment_type = 'store_pickup' AND o.status IN ('pending', 'confirmed') AND b.type <> 'branch')),
    (10, 'open_orders', FALSE, (SELECT COUNT(*) FROM orders WHERE status IN ('pending', 'confirmed'))),
    (11, 'events_to_send', FALSE, (SELECT COUNT(*) FROM outbox_events WHERE published_at IS NULL))
) AS checks (position, code, alert, count) ORDER BY position
