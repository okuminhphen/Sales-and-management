import type { QueryInterface } from "sequelize";

// The list of orders to work on reads the open ones and the refunds that wait. Reports read what was handed over, and what
// was paid back, within some days.
const statements = [
    `CREATE INDEX "idx_orders_open" ON "orders" ("store_id", "placed_at", "id") WHERE "status" IN ('pending', 'confirmed')`,
    `CREATE INDEX "idx_orders_fulfilled" ON "orders" ("store_id", "fulfilled_at") WHERE "status" = 'completed'`,
    `CREATE INDEX "idx_refunds_open" ON "refunds" ("store_id", "payment_id") WHERE "status" IN ('pending', 'processing')`,
    `CREATE INDEX "idx_refunds_completed" ON "refunds" ("store_id", "completed_at") WHERE "status" = 'completed'`,
];

export default {
    async up(query: QueryInterface): Promise<void> {
        for (const statement of statements) await query.sequelize.query(statement);
    },
};
