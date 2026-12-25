import type { QueryInterface } from "sequelize";

// The shop owes the money of a cancelled order that was paid. Looking for those orders read every order of the platform.
export default {
    async up(query: QueryInterface): Promise<void> {
        await query.sequelize.query(`CREATE INDEX "idx_orders_cancelled" ON "orders" ("store_id", "id") WHERE "status" = 'cancelled'`);
    },
};
