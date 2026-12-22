import { QueryTypes, type QueryInterface } from "sequelize";

// Gives every business row one owning shop. Composite FKs make a row that mixes two shops impossible to write.
// Until each module passes its own scope, store_id defaults to happyshop. An unscoped write therefore lands in
// that shop, or fails its composite FK when it touches another shop's record. A later migration drops the default.
const scopedTables = [
    "customers", "customer_addresses", "branches", "employees",
    "categories", "products", "product_variants", "reviews", "banners",
    "carts", "cart_items", "orders", "order_items", "order_status_history",
    "vouchers", "voucher_branches", "voucher_redemptions", "payments", "payment_events",
    "shipments", "shipment_events", "returns", "return_items", "refunds",
    "inventories", "inventory_reservations", "inventory_movements",
    "stock_requests", "stock_request_items", "stock_request_history",
    "transfer_receipts", "transfer_receipt_items", "transfer_history",
    "conversations", "messages", "conversation_events", "conversation_read_states", "assistant_runs",
    "notifications", "behavior_events", "customer_product_stats", "outbox_events",
] as const;

// These two are keyed by their parents, so no other table references them.
const withoutOwnId = new Set<string>(["voucher_branches", "conversation_read_states"]);

// Business values become unique per shop. Constraint names stay because the application matches on them.
// Account lookups run on every request, so account_id leads and still serves the accounts FK.
// Payment merchant references, shipment request keys and event ids stay global: callbacks arrive without a shop.
const businessKeys = [
    ["customers", "uq_customers_account", "account_id, store_id"],
    ["employees", "uq_employees_account", "account_id, store_id"],
    ["employees", "uq_employees_code", "store_id, code"],
    ["branches", "uq_branches_code", "store_id, code"],
    ["categories", "uq_categories_code", "store_id, code"],
    ["categories", "uq_categories_slug", "store_id, slug"],
    ["products", "uq_products_slug", "store_id, slug"],
    ["orders", "uq_orders_code", "store_id, code"],
    ["orders", "uq_orders_checkout_key", "store_id, checkout_key"],
    ["vouchers", "uq_vouchers_code", "store_id, code"],
    ["payments", "uq_payment_provider_transaction", "store_id, provider, provider_transaction_id"],
    ["payment_events", "uq_payment_event_provider_key", "store_id, provider, event_key"],
    ["returns", "uq_returns_code", "store_id, code"],
    ["returns", "uq_returns_request_key", "store_id, request_key"],
    ["refunds", "uq_refunds_idempotency_key", "store_id, idempotency_key"],
    ["inventory_reservations", "uq_inventory_reservations_idempotency_key", "store_id, idempotency_key"],
    ["inventory_movements", "uq_inventory_movements_idempotency_key", "store_id, idempotency_key"],
    ["stock_requests", "uq_stock_requests_code", "store_id, code"],
    ["transfer_receipts", "uq_transfer_receipts_code", "store_id, code"],
] as const;

// [child, existing constraint, child column, parent]. The indexes on the child columns already exist.
const shopRelations = [
    ["account_roles", "fk_account_roles_branch", "branch_id", "branches"],
    ["customer_addresses", "fk_customer_addresses_customer", "customer_id", "customers"],
    ["employees", "fk_employees_branch", "branch_id", "branches"],
    ["branches", "fk_branches_manager_employee", "manager_employee_id", "employees"],
    ["categories", "fk_categories_parent", "parent_id", "categories"],
    ["products", "fk_products_category", "category_id", "categories"],
    ["product_variants", "fk_product_variants_product", "product_id", "products"],
    ["reviews", "fk_reviews_customer", "customer_id", "customers"],
    ["reviews", "fk_reviews_product", "product_id", "products"],
    ["reviews", "fk_reviews_order_item", "order_item_id", "order_items"],
    ["carts", "fk_carts_customer", "customer_id", "customers"],
    ["cart_items", "fk_cart_items_cart", "cart_id", "carts"],
    ["cart_items", "fk_cart_items_variant", "product_variant_id", "product_variants"],
    ["orders", "fk_orders_customer", "customer_id", "customers"],
    ["orders", "fk_orders_branch", "fulfillment_branch_id", "branches"],
    ["order_items", "fk_order_items_order", "order_id", "orders"],
    ["order_items", "fk_order_items_product", "product_id", "products"],
    ["order_items", "fk_order_items_variant", "product_variant_id", "product_variants"],
    ["order_status_history", "fk_order_status_history_order", "order_id", "orders"],
    ["voucher_branches", "fk_voucher_branches_voucher", "voucher_id", "vouchers"],
    ["voucher_branches", "fk_voucher_branches_branch", "branch_id", "branches"],
    ["voucher_redemptions", "fk_voucher_redemptions_voucher", "voucher_id", "vouchers"],
    ["voucher_redemptions", "fk_voucher_redemptions_order", "order_id", "orders"],
    ["voucher_redemptions", "fk_voucher_redemptions_customer", "customer_id", "customers"],
    ["payments", "fk_payments_order", "order_id", "orders"],
    ["payment_events", "fk_payment_events_payment", "payment_id", "payments"],
    ["shipments", "fk_shipments_order", "order_id", "orders"],
    ["shipment_events", "fk_shipment_events_shipment", "shipment_id", "shipments"],
    ["returns", "fk_returns_order", "order_id", "orders"],
    ["returns", "fk_returns_branch", "receiving_branch_id", "branches"],
    ["return_items", "fk_return_items_return", "return_id", "returns"],
    ["return_items", "fk_return_items_order_item", "order_item_id", "order_items"],
    ["refunds", "fk_refunds_payment", "payment_id", "payments"],
    ["refunds", "fk_refunds_return", "return_id", "returns"],
    ["inventories", "fk_inventories_branch", "branch_id", "branches"],
    ["inventories", "fk_inventories_variant", "product_variant_id", "product_variants"],
    ["inventory_reservations", "fk_inventory_reservations_inventory", "inventory_id", "inventories"],
    ["inventory_reservations", "fk_inventory_reservations_order_item", "order_item_id", "order_items"],
    ["inventory_reservations", "fk_inventory_reservations_transfer_item", "transfer_receipt_item_id", "transfer_receipt_items"],
    ["inventory_movements", "fk_inventory_movements_branch", "branch_id", "branches"],
    ["inventory_movements", "fk_inventory_movements_variant", "product_variant_id", "product_variants"],
    ["inventory_movements", "fk_inventory_movements_order_item", "order_item_id", "order_items"],
    ["inventory_movements", "fk_inventory_movements_return_item", "return_item_id", "return_items"],
    ["inventory_movements", "fk_inventory_movements_transfer_item", "transfer_receipt_item_id", "transfer_receipt_items"],
    ["stock_requests", "fk_stock_requests_from_branch", "from_branch_id", "branches"],
    ["stock_requests", "fk_stock_requests_to_branch", "to_branch_id", "branches"],
    ["stock_request_items", "fk_stock_request_items_request", "stock_request_id", "stock_requests"],
    ["stock_request_items", "fk_stock_request_items_variant", "product_variant_id", "product_variants"],
    ["stock_request_history", "fk_stock_request_history_request", "stock_request_id", "stock_requests"],
    ["transfer_receipts", "fk_transfer_receipts_request", "stock_request_id", "stock_requests"],
    ["transfer_receipts", "fk_transfer_receipts_from_branch", "from_branch_id", "branches"],
    ["transfer_receipts", "fk_transfer_receipts_to_branch", "to_branch_id", "branches"],
    ["transfer_receipt_items", "fk_transfer_receipt_items_receipt", "transfer_receipt_id", "transfer_receipts"],
    ["transfer_receipt_items", "fk_transfer_receipt_items_variant", "product_variant_id", "product_variants"],
    ["transfer_history", "fk_transfer_history_receipt", "transfer_receipt_id", "transfer_receipts"],
    ["conversations", "fk_conversations_customer", "customer_id", "customers"],
    ["conversations", "fk_conversations_branch", "branch_id", "branches"],
    ["messages", "fk_messages_conversation", "conversation_id", "conversations"],
    ["messages", "fk_messages_reply_to", "reply_to_message_id", "messages"],
    ["conversation_events", "fk_conversation_events_conversation", "conversation_id", "conversations"],
    ["conversation_events", "fk_conversation_events_from_branch", "from_branch_id", "branches"],
    ["conversation_events", "fk_conversation_events_to_branch", "to_branch_id", "branches"],
    ["conversation_read_states", "fk_conversation_reads_conversation", "conversation_id", "conversations"],
    ["assistant_runs", "fk_assistant_runs_conversation", "conversation_id", "conversations"],
    ["assistant_runs", "fk_assistant_runs_trigger", "trigger_message_id", "messages"],
    ["assistant_runs", "fk_assistant_runs_response", "response_message_id", "messages"],
    ["behavior_events", "fk_behavior_events_customer", "customer_id", "customers"],
    ["behavior_events", "fk_behavior_events_product", "product_id", "products"],
    ["customer_product_stats", "fk_customer_product_stats_customer", "customer_id", "customers"],
    ["customer_product_stats", "fk_customer_product_stats_product", "product_id", "products"],
] as const;

export default {
    async up(query: QueryInterface): Promise<void> {
        // PostgreSQL DDL is transactional, so a failure leaves the previous schema untouched.
        await query.sequelize.transaction(async (transaction) => {
            const run = (sql: string) => query.sequelize.query(sql, { transaction });

            // The existing shop has no confirmed owner yet. Nobody inherits it from an admin role.
            await run(`ALTER TABLE "stores" ALTER COLUMN "owner_account_id" DROP NOT NULL,
                ADD CONSTRAINT "ck_stores_owner" CHECK ("owner_account_id" IS NOT NULL OR "slug" = 'happyshop')`);
            const [legacy] = await query.sequelize.query<{ id: string }>(`INSERT INTO "stores"
                ("industry_profile_id", "slug", "name", "creation_key", "creation_hash", "created_at", "updated_at")
                SELECT id, 'happyshop', 'HappyShop', 'migration:0008', repeat('0', 64), statement_timestamp(), statement_timestamp()
                FROM "industry_profiles" WHERE "code" = 'fashion' AND "version" = 1
                RETURNING CAST(id AS TEXT) AS id`, { transaction, type: QueryTypes.SELECT });
            if (!legacy || !/^[1-9][0-9]*$/.test(legacy.id)) throw new Error("Store scope migration could not create happyshop.");

            for (const table of scopedTables) {
                await run(`ALTER TABLE "${table}" ADD COLUMN "store_id" BIGINT NOT NULL DEFAULT ${legacy.id}`);
            }
            // Shops created in Studio before this migration already own their creation events.
            await run(`UPDATE "outbox_events" SET "store_id" = CAST("aggregate_id" AS BIGINT) WHERE "aggregate_type" = 'store'`);

            // Platform-wide grants have no shop, so this column is nullable and has no default.
            await run(`ALTER TABLE "account_roles" ADD COLUMN "store_id" BIGINT NULL`);
            await run(`UPDATE "account_roles" SET "store_id" = ${legacy.id} WHERE "scope_type" = 'branch'`);
            await run(`ALTER TABLE "account_roles"
                DROP CONSTRAINT "account_roles_scope_type_check",
                DROP CONSTRAINT "chk_account_role_scope",
                ADD CONSTRAINT "account_roles_scope_type_check" CHECK ("scope_type" IN ('global', 'store', 'branch')),
                ADD CONSTRAINT "chk_account_role_scope" CHECK (
                    ("scope_type" = 'global' AND "store_id" IS NULL AND "branch_id" IS NULL AND "scope_key" = 'GLOBAL')
                    OR ("scope_type" = 'store' AND "store_id" IS NOT NULL AND "branch_id" IS NULL AND "scope_key" = CONCAT('STORE:', "store_id"))
                    OR ("scope_type" = 'branch' AND "store_id" IS NOT NULL AND "branch_id" IS NOT NULL AND "scope_key" = CONCAT('BRANCH:', "branch_id")))`);

            for (const table of [...scopedTables, "account_roles"]) {
                await run(withoutOwnId.has(table)
                    ? `CREATE INDEX "idx_${table}_store" ON "${table}" ("store_id")`
                    : `ALTER TABLE "${table}" ADD CONSTRAINT "uq_${table}_store" UNIQUE ("store_id", "id")`);
                await run(`ALTER TABLE "${table}" ADD CONSTRAINT "fk_${table}_store" FOREIGN KEY ("store_id")
                    REFERENCES "stores" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT`);
            }
            for (const [table, name, columns] of businessKeys) {
                await run(`ALTER TABLE "${table}" DROP CONSTRAINT "${name}", ADD CONSTRAINT "${name}" UNIQUE (${columns})`);
            }
            await run(`DROP INDEX "uq_product_variants_sku"`);
            await run(`CREATE UNIQUE INDEX "uq_product_variants_sku" ON "product_variants" ("store_id", lower("sku"))`);

            for (const [table, name, column, parent] of shopRelations) {
                const onDelete = name === "fk_cart_items_cart" ? "CASCADE" : "RESTRICT";
                await run(`ALTER TABLE "${table}" DROP CONSTRAINT "${name}",
                    ADD CONSTRAINT "${name}" FOREIGN KEY ("store_id", "${column}")
                    REFERENCES "${parent}" ("store_id", "id") ON DELETE ${onDelete} ON UPDATE RESTRICT`);
            }
        });
    },
};
