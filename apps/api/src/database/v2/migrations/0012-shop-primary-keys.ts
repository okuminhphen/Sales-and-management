import { QueryTypes, type QueryInterface } from "sequelize";

// Every row of a shop is identified by its shop first, so rows of one shop can later live together on one server or in
// one partition: both need the shop in the primary key. See docs/adr/0005-shop-primary-keys.md.
// The pair (store_id, id) was already unique for the foreign keys, so the two keys trade places: no index is added.
// `id` stays unique across shops, because most lookups still name only the id.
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
const otherPairNames: Readonly<Record<string, string>> = {
    store_commands: "uq_store_command_id", storefront_revisions: "uq_revision_store",
};
const pairName = (table: string): string => otherPairNames[table] ?? `uq_${table}_store`;

// These rows have no id of their own. The new key starts with the shop, which the old shop index was for.
const links = [
    { table: "voucher_branches", columns: `"store_id", "voucher_id", "branch_id"` },
    { table: "conversation_read_states", columns: `"store_id", "conversation_id", "account_id"` },
] as const;

type ForeignKey = { table: string; name: string; definition: string };

export default {
    async up(query: QueryInterface): Promise<void> {
        await query.sequelize.transaction(async (transaction) => {
            const run = (sql: string) => query.sequelize.query(sql, { transaction });
            // A foreign key depends on the unique key it points at, so it has to step aside while that key is replaced.
            const foreignKeys = await query.sequelize.query<ForeignKey>(
                `SELECT child.relname AS "table", fk.conname AS name, pg_get_constraintdef(fk.oid) AS definition
                 FROM pg_constraint fk
                 JOIN pg_class child ON child.oid = fk.conrelid
                 JOIN pg_constraint target ON target.conindid = fk.conindid AND target.contype = 'u'
                 WHERE fk.contype = 'f' AND fk.connamespace = current_schema()::regnamespace AND target.conname IN (:names)
                 ORDER BY child.relname, fk.conname`,
                { replacements: { names: tables.map(pairName) }, transaction, type: QueryTypes.SELECT });
            for (const { table, name } of foreignKeys) await run(`ALTER TABLE "${table}" DROP CONSTRAINT "${name}"`);
            for (const table of tables) {
                await run(`ALTER TABLE "${table}" DROP CONSTRAINT "${table}_pkey", DROP CONSTRAINT "${pairName(table)}",
                    ADD CONSTRAINT "${table}_pkey" PRIMARY KEY ("store_id", "id"), ADD CONSTRAINT "uq_${table}_id" UNIQUE ("id")`);
            }
            for (const { table, columns } of links) {
                await run(`ALTER TABLE "${table}" DROP CONSTRAINT "${table}_pkey", ADD CONSTRAINT "${table}_pkey" PRIMARY KEY (${columns})`);
                await run(`DROP INDEX "idx_${table}_store"`);
            }
            for (const { table, name, definition } of foreignKeys) {
                await run(`ALTER TABLE "${table}" ADD CONSTRAINT "${name}" ${definition}`);
            }
        });
    },
};
