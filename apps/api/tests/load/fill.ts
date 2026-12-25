import { QueryTypes } from "sequelize";
import { databaseEnv } from "../../src/config/database-env.js";
import { createV2Sequelize } from "../../src/database/v2/connection.js";
import { createSalesV2Persistence } from "../../src/database/v2/models.js";
import { openTestShop, publishTestShop, stockTestShop } from "../integration/support/testShop.js";

/**
 * Fills a database with shops, goods, customers and orders for a load test. The first shop holds a quarter of all orders.
 * Only for a database whose name ends in _load, after db:migrate and db:seed. See docs/quality/testing-strategy.md.
 */
const shops = 200, products = 100, customers = 200, orders = 200_000;
if (!databaseEnv.DATABASE_NAME.endsWith("_load")) throw new Error("The load data goes only into a database whose name ends in _load.");
const db = createV2Sequelize();
const persistence = createSalesV2Persistence(db);
const run = (sql: string) => db.query(sql);
try {
    const [{ filled }] = await db.query<{ filled: boolean }>("SELECT EXISTS (SELECT 1 FROM orders) AS filled", { type: QueryTypes.SELECT }) as [{ filled: boolean }];
    if (filled) throw new Error("This database already has orders. Start with a new one.");
    for (let shop = 0; shop < shops; shop += 1) {
        const owner = await openTestShop(persistence, (["fashion", "electronics", "furniture", "general"] as const)[shop % 4]);
        await stockTestShop(persistence, owner, { price: "150000", suffix: "TAI" });
        await publishTestShop(persistence, owner.storeId);
    }
    const now = "statement_timestamp(), statement_timestamp()";
    // Numbered shops make the rest plain arithmetic: shop 1 is the big one.
    await run(`CREATE TEMP TABLE load_shops AS SELECT s.id AS store_id, ROW_NUMBER() OVER (ORDER BY s.id) AS shop, b.id AS branch_id, p.category_id
        FROM stores s JOIN branches b ON b.store_id = s.id AND b.code = 'QUAY-TAI' JOIN products p ON p.store_id = s.id`);
    for (const sql of [
        `INSERT INTO products (store_id, category_id, name, slug, base_price, status, product_kind, attributes, created_at, updated_at)
            SELECT store_id, category_id, 'Ghế gỗ sồi mẫu ' || n, 'ghe-tai-' || n, 100000 + n * 1000, 'active', 'chair', '{}', ${now}
            FROM load_shops, generate_series(1, ${products}) n`,
        `INSERT INTO product_variants (store_id, product_id, sku, option_key, status, created_at, updated_at)
            SELECT store_id, id, 'TAI-' || id, 'default', 'active', ${now} FROM products WHERE slug LIKE 'ghe-tai-%'`,
        `INSERT INTO inventories (store_id, branch_id, product_variant_id, stock, created_at, updated_at)
            SELECT v.store_id, l.branch_id, v.id, 100000, ${now} FROM product_variants v JOIN load_shops l USING (store_id) WHERE v.sku LIKE 'TAI-%'`,
        `INSERT INTO accounts (email, status, email_verified_at, created_at, updated_at)
            SELECT 'khach-' || shop || '-' || n || '@example.test', 'active', statement_timestamp(), ${now} FROM load_shops, generate_series(1, ${customers}) n`,
        `INSERT INTO account_roles (account_id, role_id, scope_type, scope_key, assigned_at)
            SELECT a.id, r.id, 'global', 'GLOBAL', statement_timestamp() FROM accounts a, roles r WHERE r.code = 'CUSTOMER' AND a.email LIKE 'khach-%'`,
        `INSERT INTO customers (store_id, account_id, full_name, phone, created_at, updated_at)
            SELECT l.store_id, a.id, 'Khách ' || a.id, '09' || LPAD(CAST(a.id AS TEXT), 8, '0'), ${now}
            FROM accounts a JOIN load_shops l ON l.shop = CAST(SPLIT_PART(a.email, '-', 2) AS BIGINT) WHERE a.email LIKE 'khach-%'`,
        `CREATE TEMP TABLE load_customers AS SELECT store_id, id, ROW_NUMBER() OVER (PARTITION BY store_id ORDER BY id) AS place FROM customers`,
        // Two years of orders. One in 25 is still open, one in 25 was cancelled.
        `INSERT INTO orders (store_id, code, checkout_key, customer_id, fulfillment_branch_id, channel, fulfillment_type, status, fulfillment_status,
                subtotal_amount, total_amount, customer_name, customer_phone, placed_at, fulfilled_at, cancelled_at, payment_mode, created_at, updated_at)
            SELECT l.store_id, 'TAI' || n, 'tai-' || n, c.id, l.branch_id, 'online', 'store_pickup', s.status,
                CASE s.status WHEN 'completed' THEN 'fulfilled' WHEN 'cancelled' THEN 'cancelled' ELSE 'unfulfilled' END,
                150000, 150000, 'Khách ' || c.id, '0900000000', s.at, CASE WHEN s.status = 'completed' THEN s.at + INTERVAL '1 DAY' END,
                CASE WHEN s.status = 'cancelled' THEN s.at + INTERVAL '1 DAY' END, CASE WHEN n % 2 = 0 THEN 'vnpay' ELSE 'cash_pickup' END, s.at, s.at
            FROM generate_series(1, ${orders}) n
            CROSS JOIN LATERAL (SELECT CASE WHEN n % 25 = 0 THEN 'pending' WHEN n % 25 = 1 THEN 'cancelled' ELSE 'completed' END AS status,
                statement_timestamp() - INTERVAL '2 DAY' - n * INTERVAL '5 MINUTE' AS at) s
            JOIN load_shops l ON l.shop = CASE WHEN n % 4 = 0 THEN 1 ELSE 1 + (n / 4) % ${shops} END
            JOIN load_customers c ON c.store_id = l.store_id AND c.place = 1 + (n / 7) % ${customers}`,
        `INSERT INTO order_items (store_id, order_id, product_id, product_variant_id, sku_snapshot, product_name_snapshot, unit_price, quantity, line_total,
                options_snapshot, created_at)
            SELECT o.store_id, o.id, v.product_id, v.id, v.sku, 'Ghế', 150000, 1, 150000, '[]', o.created_at
            FROM orders o JOIN LATERAL (SELECT * FROM product_variants p WHERE p.store_id = o.store_id ORDER BY p.id LIMIT 1) v ON TRUE`,
        `INSERT INTO payments (store_id, order_id, payment_method_id, provider, merchant_reference, amount, status, paid_at, created_at, updated_at)
            SELECT o.store_id, o.id, m.id, 'vnpay', 'tai:' || o.id, 150000, CASE WHEN o.status = 'cancelled' THEN 'failed' ELSE 'completed' END,
                CASE WHEN o.status <> 'cancelled' THEN o.placed_at END, o.placed_at, o.placed_at
            FROM orders o JOIN payment_methods m ON m.code = 'VNPAY' WHERE o.payment_mode = 'vnpay'`,
        "ANALYZE",
    ]) await run(sql);
    console.log(await db.query("SELECT (SELECT COUNT(*) FROM stores) AS shops, (SELECT COUNT(*) FROM products) AS products, (SELECT COUNT(*) FROM orders) AS orders",
        { type: QueryTypes.SELECT }));
} finally {
    await db.close();
}
