import { describe, expect, it } from "vitest";
import { tablesWithoutShop } from "../integration/support/shopScopeOfSql.js";

const tables = new Set(["orders", "order_items", "customers", "inventories", "branches", "vouchers"]);
const missing = (sql: string) => tablesWithoutShop(sql, tables);

/** The check that runs on every statement of the integration tests must itself be right about what it reads. */
describe("Finding a statement that names no shop", () => {
    it.each([
        ["one table by its id", "SELECT id FROM orders WHERE id = ? FOR UPDATE", ["orders"]],
        ["an update by id", "UPDATE orders SET status = ? WHERE id = ?", ["orders"]],
        ["a shop that is written, not asked for", "UPDATE orders SET store_id = ? WHERE id = ?", ["orders"]],
        ["a shop that is only read", "SELECT store_id FROM orders WHERE id = ?", ["orders"]],
        ["a deletion", "DELETE FROM order_items WHERE order_id = ?", ["order_items"]],
        ["one side of a join", "SELECT 1 FROM orders o JOIN order_items i ON i.order_id = o.id WHERE o.store_id = ?", ["order_items"]],
        ["two tables that only agree with each other", "SELECT 1 FROM orders o JOIN order_items i ON i.store_id = o.store_id WHERE o.id = ?", ["orders", "order_items"]],
        ["a list of tables", "SELECT 1 FROM orders o, customers c WHERE o.store_id = ? AND c.id = o.customer_id", ["customers"]],
        ["a subquery", "SELECT 1 FROM orders o WHERE o.store_id = ? AND EXISTS (SELECT 1 FROM order_items i WHERE i.order_id = o.id)", ["order_items"]],
        ["the second half of a union", "SELECT id FROM orders WHERE store_id = ? UNION ALL SELECT id FROM vouchers WHERE id = ?", ["vouchers"]],
        ["a query of Sequelize", 'SELECT "id" FROM "orders" AS "Order" WHERE "Order"."id" = \'7\'', ["orders"]],
        ["words inside a text value", "SELECT id FROM orders WHERE note = 'store_id = 1'", ["orders"]],
        ["words inside a comment", "SELECT id FROM orders -- store_id = 1\n WHERE id = ?", ["orders"]],
        ["a table inside a derived table", "SELECT 1 FROM (SELECT id FROM orders WHERE id = ?) o", ["orders"]],
        ["a table next to a derived one", "SELECT 1 FROM orders o JOIN (SELECT order_id FROM order_items WHERE store_id = ?) i ON i.order_id = o.id", ["orders"]],
        ["a mark without a reason", "/* every shop */ SELECT id FROM orders WHERE id = ?", ["orders"]],
        ["the source of an insert", "INSERT INTO order_items (store_id, order_id) SELECT o.store_id, o.id FROM orders o WHERE o.id = ?", ["orders"]],
    ])("reports %s", (_name, sql, expected) => expect(missing(sql).sort()).toEqual([...expected].sort()));

    it.each([
        ["one table", "SELECT id FROM orders WHERE store_id = ? AND id = ? FOR UPDATE"],
        ["an update", "UPDATE orders SET status = ? WHERE store_id = ? AND id = ?"],
        ["an update from another table", "UPDATE inventories i SET stock = 0 FROM branches b WHERE b.store_id = ? AND i.store_id = b.store_id AND i.branch_id = b.id"],
        ["a join through the shop of the first table", "SELECT 1 FROM orders o LEFT JOIN order_items i ON i.store_id = o.store_id AND i.order_id = o.id WHERE o.store_id = ?"],
        ["a join that starts at the second table", "SELECT 1 FROM orders o JOIN customers c ON o.store_id = c.store_id AND c.id = o.customer_id WHERE c.store_id = :storeId"],
        ["a subquery that follows its outer query", "SELECT (SELECT count(*) FROM order_items i WHERE i.store_id = o.store_id AND i.order_id = o.id) FROM orders o WHERE o.store_id = ?"],
        ["a subquery without a name for its table", "SELECT 1 FROM orders o WHERE o.store_id = ? AND o.id IN (SELECT order_id FROM order_items WHERE store_id = ?)"],
        ["a query of Sequelize", 'SELECT "Order"."id" FROM "orders" AS "Order" LEFT OUTER JOIN "customers" AS "customer" ON "Order"."customer_id" = "customer"."id" AND "customer"."store_id" = \'7\' WHERE "Order"."store_id" = \'7\''],
        ["the shop itself", "SELECT 1 FROM stores s JOIN orders o ON o.store_id = s.id WHERE s.slug = ?"],
        ["an insert", "INSERT INTO orders (store_id, id) VALUES (?, ?) ON CONFLICT (store_id, id) DO UPDATE SET id = excluded.id RETURNING id"],
        ["a table joined to a derived one", "SELECT 1 FROM (SELECT * FROM orders o WHERE o.store_id = ?) o JOIN customers c ON c.store_id = o.store_id AND c.id = o.customer_id"],
        ["a lateral subquery", "SELECT 1 FROM orders o CROSS JOIN LATERAL (SELECT count(*) FROM order_items i WHERE i.store_id = o.store_id AND i.order_id = o.id) n WHERE o.store_id = ?"],
        ["the time inside a value", "SELECT extract(epoch FROM placed_at) FROM orders WHERE id = ? AND store_id = ?"],
        ["a comparison with FROM", "SELECT id FROM orders WHERE store_id = ? AND customer_id IS DISTINCT FROM branch_id"],
        ["work that says why it looks at every shop", "/* every shop: one worker expires all of them */ SELECT id FROM orders WHERE expires_at < now()"],
        ["tables shared by every shop", "SELECT id FROM accounts WHERE id = ?"],
    ])("accepts %s", (_name, sql) => expect(missing(sql)).toEqual([]));
});
