-- HappyShop M0. Read-only V2 inventory on an approved copy. No customer data or secrets in output.
-- Keep this report before and after rehearsal, while the original V2 columns still exist.
SET TRANSACTION ISOLATION LEVEL REPEATABLE READ;
START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY;

SELECT DATABASE() AS target_schema, UTC_TIMESTAMP(3) AS measured_at;
SELECT name, checksum FROM database_v2_migrations ORDER BY name;

SELECT r.code AS role_code, ar.scope_type, COUNT(*) AS grants_count
FROM account_roles ar JOIN roles r ON r.id = ar.role_id
GROUP BY r.code, ar.scope_type ORDER BY r.code, ar.scope_type;

SELECT
    (SELECT COUNT(*) FROM accounts WHERE status = 'active' AND email_verified_at IS NULL) AS active_unverified,
    (SELECT COUNT(*) FROM customers WHERE account_id IS NULL) AS customers_without_login,
    (SELECT COUNT(*) FROM employees WHERE account_id IS NULL) AS employees_without_login,
    (SELECT COUNT(*) FROM branches) AS branches,
    (SELECT COUNT(*) FROM categories) AS categories,
    (SELECT COUNT(*) FROM products) AS products,
    (SELECT COUNT(*) FROM product_variants) AS variants,
    (SELECT COUNT(*) FROM sizes s WHERE NOT EXISTS
        (SELECT 1 FROM product_variants pv WHERE pv.size_id = s.id)) AS unused_sizes,
    (SELECT COUNT(*) FROM carts) AS carts,
    (SELECT COUNT(*) FROM cart_items) AS cart_items;

SELECT status, fulfillment_status, COUNT(*) AS orders_count, SUM(total_amount) AS order_total
FROM orders GROUP BY status, fulfillment_status ORDER BY status, fulfillment_status;
SELECT provider, status, COUNT(*) AS attempts, SUM(amount) AS payment_total
FROM payments GROUP BY provider, status ORDER BY provider, status;
SELECT status, COUNT(*) AS refunds_count, SUM(amount) AS refund_total
FROM refunds GROUP BY status ORDER BY status;
SELECT status, COUNT(*) AS claims, SUM(discount_amount) AS discount_total
FROM voucher_redemptions GROUP BY status ORDER BY status;

SELECT
    (SELECT COUNT(*) FROM order_items oi LEFT JOIN product_variants pv ON pv.id = oi.product_variant_id
        WHERE pv.id IS NULL OR oi.product_id IS NULL OR pv.product_id <> oi.product_id) AS unresolved_items,
    (SELECT COUNT(*) FROM orders o JOIN branches b ON b.id = o.fulfillment_branch_id
        WHERE o.fulfillment_type = 'store_pickup' AND b.type <> 'branch') AS pickup_at_non_store,
    (SELECT COUNT(*) FROM voucher_redemptions v JOIN orders o ON o.id = v.order_id
        WHERE v.status = 'reserved' AND o.status = 'cancelled') AS cancelled_reserved_vouchers,
    (SELECT COUNT(*) FROM inventory_reservations
        WHERE status = 'active' AND expires_at < UTC_TIMESTAMP()) AS expired_active_holds;

SELECT i.branch_id, i.product_variant_id, i.stock, COALESCE(h.quantity, 0) AS reserved,
       i.stock - COALESCE(h.quantity, 0) AS available
FROM inventories i LEFT JOIN (
    SELECT inventory_id, SUM(quantity) AS quantity FROM inventory_reservations
    WHERE status = 'active' GROUP BY inventory_id
) h ON h.inventory_id = i.id
ORDER BY i.branch_id, i.product_variant_id;

SELECT event_type, COUNT(*) AS pending, MIN(occurred_at) AS oldest_unpublished
FROM outbox_events WHERE published_at IS NULL GROUP BY event_type ORDER BY event_type;
COMMIT;
