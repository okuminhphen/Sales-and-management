import type { QueryInterface } from "sequelize";

// Migration 0012 kept a second key on `id` alone for statements that named only the id. Every statement now names the
// shop too, and an integration test fails for one that does not, so these keys are only written to and never read.
// One counter per table still hands out the ids, so two shops never share one. See docs/adr/0005-shop-primary-keys.md.
const tables = [
    "customers", "customer_addresses", "branches", "employees",
    "categories", "products", "product_variants", "reviews", "banners",
    "carts", "cart_items", "orders", "order_items", "order_status_history",
    "vouchers", "voucher_redemptions", "payments", "payment_events",
    "shipments", "shipment_events", "returns", "return_items", "refunds",
    "inventories", "inventory_reservations", "inventory_movements",
    "stock_requests", "stock_request_items", "stock_request_history",
    "transfer_receipts", "transfer_receipt_items", "transfer_history",
    "conversations", "messages", "conversation_events", "assistant_runs", "notifications",
    "behavior_events", "customer_product_stats", "outbox_events",
    "store_commands", "storefront_revisions",
] as const;

export default {
    async up(query: QueryInterface): Promise<void> {
        await query.sequelize.transaction(async (transaction) => {
            const run = (sql: string) => query.sequelize.query(sql, { transaction });
            for (const table of tables) await run(`ALTER TABLE "${table}" DROP CONSTRAINT "uq_${table}_id"`);
            // A worker asks for the oldest waiting event of the kinds it handles. Kinds that nothing handles yet, such as
            // those of orders, wait forever, and the old index made the worker read all of them each time.
            await run(`DROP INDEX "idx_outbox_events_dispatch"`);
            await run(`CREATE INDEX "idx_outbox_events_dispatch" ON "outbox_events" ("event_type", "id") WHERE "published_at" IS NULL`);
        });
    },
};
