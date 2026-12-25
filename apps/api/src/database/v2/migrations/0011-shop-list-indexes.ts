import type { QueryInterface } from "sequelize";

// A shop list filters by the leading columns and shows the newest rows first, so its index holds them in that order.
// PostgreSQL reads an index backwards just as well, hence no DESC. Each one takes the place of an index that mixed
// all shops or sorted orders by created_at while the lists sort by placed_at. Adding without replacing made the
// orders of a quiet branch slower to read and products slower to write: see specs/014-shop-lists/research.md.
const lists = [
    { table: "orders", replaced: "idx_orders_status_created", name: "idx_orders_store_placed", columns: ["store_id", "placed_at", "id"] },
    { table: "orders", replaced: "idx_orders_branch_status_created", name: "idx_orders_branch_placed", columns: ["store_id", "fulfillment_branch_id", "placed_at", "id"] },
    { table: "orders", replaced: "idx_orders_customer_created", name: "idx_orders_customer_placed", columns: ["store_id", "customer_id", "placed_at", "id"] },
    { table: "products", replaced: "idx_products_status_created", name: "idx_products_store_status_created", columns: ["store_id", "status", "created_at", "id"] },
] as const;

export default {
    async up(query: QueryInterface): Promise<void> {
        await query.sequelize.transaction(async (transaction) => {
            for (const { table, replaced, name, columns } of lists) {
                await query.sequelize.query(`DROP INDEX "${replaced}"`, { transaction });
                await query.sequelize.query(
                    `CREATE INDEX "${name}" ON "${table}" (${columns.map((column) => `"${column}"`).join(", ")})`, { transaction });
            }
        });
    },
};
