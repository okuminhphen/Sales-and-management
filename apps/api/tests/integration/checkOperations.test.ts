import { randomUUID } from "node:crypto";
import { QueryTypes, type Sequelize, type Transaction } from "sequelize";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { env } from "../../src/config/env.js";
import { createV2Sequelize } from "../../src/database/v2/connection.js";
import { createSalesV2Persistence } from "../../src/database/v2/models.js";
import { readOpenExceptions } from "../../src/database/v2/reconcile.js";
import { seedV2Database } from "../../src/database/v2/seed.js";
import type { V2AccessContext } from "../../src/modules/identity-access/application/access-context.js";
import { openTestShop, stockTestShop, type StockedShop } from "./support/testShop.js";

describe.skipIf(process.env.RUN_DATABASE_V2_TESTS !== "true")("Cases the platform reports on its own", () => {
    let db: Sequelize, owner: V2AccessContext, shop: StockedShop, customerId: string;
    beforeAll(async () => {
        if (!env.V2_MIGRATIONS_TARGET_DATABASE?.endsWith("_test")) throw new Error("Requires an isolated test database.");
        db = createV2Sequelize(env.V2_MIGRATIONS_TARGET_DATABASE);
        await seedV2Database(db, { email: `ops-${randomUUID()}@example.test`, password: "operations-admin-password-123" });
        const persistence = createSalesV2Persistence(db);
        owner = await openTestShop(persistence);
        shop = await stockTestShop(persistence, owner, { price: "150000", suffix: "OPS" });
        [{ id: customerId }] = await db.query<{ id: string }>(`INSERT INTO customers (store_id, full_name, created_at, updated_at)
            VALUES (?, 'Lan', statement_timestamp(), statement_timestamp()) RETURNING id`, { type: QueryTypes.SELECT, replacements: [owner.storeId] }) as [{ id: string }];
    });
    afterAll(async () => { await db?.close(); });

    /** How the counts move when these things happen to one order. Nothing stays behind. */
    const effect = async (happen: (insert: (sql: string, values: readonly unknown[]) => Promise<string>, order: string, transaction: Transaction) => Promise<unknown>) => {
        const transaction = await db.transaction();
        try {
            const insert = async (sql: string, values: readonly unknown[]) =>
                (await db.query<{ id: string }>(`${sql} RETURNING id`, { type: QueryTypes.SELECT, transaction, replacements: [...values] }))[0]!.id;
            const before = await readOpenExceptions(db, transaction);
            const order = await insert(`INSERT INTO orders (store_id, code, checkout_key, customer_id, fulfillment_branch_id, channel, fulfillment_type,
                    subtotal_amount, total_amount, placed_at, created_at, updated_at)
                VALUES (?, 'OPS-1', 'ops-1', ?, ?, 'online', 'store_pickup', 150000, 150000, statement_timestamp(), statement_timestamp(), statement_timestamp())`,
            [owner.storeId, customerId, shop.outlet]);
            await happen(insert, order, transaction);
            const after = await readOpenExceptions(db, transaction);
            return Object.fromEntries(after.filter(({ alert }) => alert).map(({ code, count }, index) =>
                [code, Number(count) - Number(before.filter(({ alert }) => alert)[index]!.count)]).filter(([, more]) => more !== 0));
        } finally {
            await transaction.rollback();
        }
    };
    const hold = (minutesLate: number, quantity = 1, waiting = false) => effect(async (insert, order) => {
        if (waiting) await insert(`INSERT INTO payments (store_id, order_id, payment_method_id, provider, merchant_reference, amount, status, created_at, updated_at)
            SELECT ?, ?, id, 'vnpay', 'waiting', 150000, 'processing', now(), now() FROM payment_methods WHERE code='VNPAY'`, [owner.storeId, order]);
        return insert(`INSERT INTO inventory_reservations
            (store_id, inventory_id, order_item_id, quantity, status, expires_at, idempotency_key, created_at, updated_at)
        SELECT store_id, id, ?, ?, 'active', statement_timestamp() - ? * INTERVAL '1 MINUTE', 'ops-hold', statement_timestamp() - INTERVAL '1 DAY', statement_timestamp()
        FROM inventories WHERE store_id = ? AND product_variant_id = ?`, [await insert(`INSERT INTO order_items (store_id, order_id, product_id, product_variant_id,
            sku_snapshot, product_name_snapshot, unit_price, quantity, line_total, options_snapshot, created_at)
        VALUES (?, ?, ?, ?, 'GHE-OPS', 'Ghế', 150000, 1, 150000, '[]', statement_timestamp())`, [owner.storeId, order, shop.product, shop.variant]),
        quantity, minutesLate, owner.storeId, shop.variant]);
    });
    const pay = (status: string, hoursAgo: number, cancelledHoursAgo?: number) => effect(async (insert, order, transaction) => {
        await insert(`INSERT INTO payments (store_id, order_id, payment_method_id, provider, merchant_reference, amount, status, paid_at, created_at, updated_at)
            SELECT ?, ?, id, 'vnpay', 'ops-1', 150000, CAST(? AS TEXT), CASE WHEN CAST(? AS TEXT) = 'completed' THEN statement_timestamp() - ? * INTERVAL '1 HOUR' END,
                statement_timestamp() - ? * INTERVAL '1 HOUR', statement_timestamp() FROM payment_methods WHERE code = 'VNPAY'`,
        [owner.storeId, order, status, status, hoursAgo, hoursAgo]);
        if (cancelledHoursAgo !== undefined) await db.query(`UPDATE orders SET status = 'cancelled', fulfillment_status = 'cancelled',
            cancelled_at = statement_timestamp() - ? * INTERVAL '1 HOUR' WHERE store_id = ? AND id = ?`, { transaction, replacements: [cancelledHoursAgo, owner.storeId, order] });
    });

    it("says nothing about an ordinary order", async () => {
        expect(await effect(async () => undefined)).toEqual({});
    });

    it("reports held goods only once the worker had time to let them go", async () => {
        expect(await hold(2)).toEqual({});
        expect(await hold(15)).toEqual({ holds_past_their_end: 1 });
        expect(await hold(15, 1, true)).toEqual({ holds_protected_by_payment: 1 });
        expect(await hold(-30, 101)).toEqual({ stock_below_active_holds: 1 });
    });

    it("reports a VNPay payment nobody knows the end of, but not one that is still being made", async () => {
        expect(await pay("processing", 0.5)).toEqual({});
        expect(await pay("processing", 2)).toEqual({ payments_unclear_for_an_hour: 1 });
        expect(await pay("completed", 2)).toEqual({});
    });

    it("gives the shop a day to send the money of a cancelled order back", async () => {
        expect(await pay("completed", 30, 5)).toEqual({});
        expect(await pay("completed", 30, 26)).toEqual({ cancelled_orders_holding_money_for_a_day: 1 });
        // The money came in after the order was cancelled, so the day starts there.
        expect(await pay("completed", 5, 26)).toEqual({});
        // Nothing was taken, so there is nothing to send back.
        expect(await pay("failed", 30, 26)).toEqual({});
    });
});
