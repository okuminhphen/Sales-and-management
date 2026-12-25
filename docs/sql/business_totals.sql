/* every shop: totals of a whole database, compared before and after a restore or an upgrade.
   One read-only statement without customer data. It uses only columns that every schema revision has. */
SELECT topic, key, CAST(COUNT(*) AS TEXT) AS rows, CAST(TRIM_SCALE(COALESCE(SUM(amount), 0)) AS TEXT) AS amount
FROM (
    SELECT 'orders' AS topic, status || ' ' || fulfillment_status AS key, total_amount AS amount FROM orders
    UNION ALL SELECT 'order items', 'all', line_total FROM order_items
    UNION ALL SELECT 'payments', provider || ' ' || status, amount FROM payments
    UNION ALL SELECT 'refunds', status, amount FROM refunds
    UNION ALL SELECT 'vouchers used', status, discount_amount FROM voucher_redemptions
    UNION ALL SELECT 'stock', 'branch ' || branch_id, stock FROM inventories
    UNION ALL SELECT 'stock holds', status, quantity FROM inventory_reservations
    UNION ALL SELECT 'stock movements', 'all', quantity_delta FROM inventory_movements
    UNION ALL SELECT 'accounts', status, 0 FROM accounts
    UNION ALL SELECT 'roles granted', r.code, 0 FROM account_roles g JOIN roles r ON r.id = g.role_id
    UNION ALL SELECT 'products', status, 0 FROM products
    UNION ALL SELECT 'conversations', 'all', 0 FROM conversations
    UNION ALL SELECT 'messages', 'all', 0 FROM messages
    UNION ALL SELECT 'events to send', event_type, 0 FROM outbox_events WHERE published_at IS NULL
) AS facts
GROUP BY topic, key ORDER BY topic, key
