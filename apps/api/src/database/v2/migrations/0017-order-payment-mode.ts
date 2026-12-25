import type { QueryInterface } from "sequelize";

// An order says how it is paid from the moment it is placed, and a confirmed one says until when it waits for its
// customer. See docs/adr/0006-order-lifecycle.md. Orders placed before this stay NULL: nobody can tell what was agreed.
export default {
    async up(query: QueryInterface): Promise<void> {
        await query.sequelize.query(`ALTER TABLE "orders"
            ADD COLUMN "payment_mode" VARCHAR(11) NULL,
            ADD COLUMN "pickup_due_at" TIMESTAMPTZ(0) NULL,
            ADD CONSTRAINT "chk_orders_payment_mode" CHECK ("payment_mode" IN ('cash_pickup', 'vnpay', 'none')),
            ADD CONSTRAINT "chk_orders_free" CHECK ("payment_mode" IS NULL OR ("payment_mode" = 'none') = ("total_amount" = 0))`);
    },
};
