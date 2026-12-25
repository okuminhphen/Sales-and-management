import { insertedId } from "../../src/database/v2/inserted-id.js";
import { randomUUID } from "node:crypto";
import { QueryTypes, Sequelize } from "sequelize";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { env } from "../../src/config/env.js";
import { createSalesV2Persistence } from "../../src/database/v2/models.js";
import { runV2Migrations } from "../../src/database/v2/migrate.js";
import { InventoryTransferReservationV2Service } from "../../src/modules/inventory-transfer/application/inventory-transfer-reservation-v2.service.js";
import { SequelizeInventoryTransferDispatchV2Repository } from "../../src/modules/inventory-transfer/persistence/inventory-transfer-dispatch-v2.repository.js";
import { SequelizeInventoryTransferReceiptV2Repository } from "../../src/modules/inventory-transfer/persistence/inventory-transfer-receipt-v2.repository.js";
import { SequelizeInventoryTransferReleaseV2Repository } from "../../src/modules/inventory-transfer/persistence/inventory-transfer-release-v2.repository.js";
import { SequelizeInventoryTransferReservationV2Repository } from "../../src/modules/inventory-transfer/persistence/inventory-transfer-reservation-v2.repository.js";
import { serializeEntityId } from "../../src/shared/contracts/database-scalars.js";
import { createStoreScopeResolver } from "../../src/modules/stores/persistence/legacy-store.js";
import type { StoreScope } from "../../src/modules/stores/application/store-scope.js";
import { HAPPYSHOP, HAPPYSHOP_PROFILE } from "./support/happyshop.js";

describe.skipIf(process.env.RUN_DATABASE_V2_TESTS !== "true")("Database V2 transfer reservation on PostgreSQL", () => {
    let sequelize: Sequelize;
    let service: InventoryTransferReservationV2Service;
    let shop: StoreScope;
    beforeAll(async () => {
        if (!env.V2_MIGRATIONS_TARGET_DATABASE?.endsWith("_test")) throw Error("An explicit _test database is required.");
        await runV2Migrations("up");
        sequelize = new Sequelize(env.V2_MIGRATIONS_TARGET_DATABASE, env.DATABASE_USER, env.DATABASE_PASSWORD, {
            host: env.DATABASE_HOST, port: env.DATABASE_PORT, dialect: "postgres", logging: false,
        });
        await sequelize.authenticate();
        shop = await createStoreScopeResolver(createSalesV2Persistence(sequelize))({});
        service = new InventoryTransferReservationV2Service({ repository:
            new SequelizeInventoryTransferReservationV2Repository(createSalesV2Persistence(sequelize)) });
    });
    afterAll(async () => { await sequelize?.close(); });

    const insert = async (sql: string, replacements: unknown[]): Promise<string> => {
        const id = insertedId(await sequelize.query(sql + " RETURNING id", { replacements, type: QueryTypes.INSERT }));
        return String(id);
    };
    const fixture = async (stock: number) => {
        const token = randomUUID().replace(/-/g, "").slice(0, 12);
        const accountId = await insert("INSERT INTO accounts (email, status, created_at, updated_at) VALUES (?, 'active', statement_timestamp(), statement_timestamp())", [`transfer-${token}@example.invalid`]);
        const supplierId = await insert(`INSERT INTO branches (store_id, code, name, address, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, 'Supplier', 'Test', statement_timestamp(), statement_timestamp())`, [`TS-${token.toUpperCase()}`]);
        const recipientId = await insert(`INSERT INTO branches (store_id, code, name, address, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, 'Recipient', 'Test', statement_timestamp(), statement_timestamp())`, [`TR-${token.toUpperCase()}`]);
        const categoryId = await insert(`INSERT INTO categories (store_id, catalog_profile_id, code, name, slug, created_at, updated_at) VALUES (${HAPPYSHOP}, ${HAPPYSHOP_PROFILE}, ?, 'Transfer', ?, statement_timestamp(), statement_timestamp())`, [`TC-${token.toUpperCase()}`, `tc-${token}`]);
        const productId = await insert(`INSERT INTO products (store_id, category_id, name, slug, base_price, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, 'Transfer', ?, '100.0000', statement_timestamp(), statement_timestamp())`, [categoryId, `tp-${token}`]);
        const sizeId = await insert("INSERT INTO sizes (name, created_at, updated_at) VALUES (?, statement_timestamp(), statement_timestamp())", [`TZ-${token.toUpperCase()}`]);
        const variantId = await insert(`INSERT INTO product_variants (store_id, product_id, option_key, sku, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, ?, ?, statement_timestamp(), statement_timestamp())`, [productId, sizeId, `TV-${token.toUpperCase()}`]);
        const inventoryId = await insert(`INSERT INTO inventories (store_id, branch_id, product_variant_id, stock, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, ?, ?, statement_timestamp(), statement_timestamp())`, [supplierId, variantId, stock]);
        const requestId = await insert(`INSERT INTO stock_requests (store_id, code, from_branch_id, to_branch_id, status, created_by_account_id, approved_by_account_id, approved_at, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, ?, ?, 'approved', ?, ?, statement_timestamp(), statement_timestamp(), statement_timestamp())`, [`TREQ-${token.toUpperCase()}`, recipientId, supplierId, accountId, accountId]);
        await insert(`INSERT INTO stock_request_items (store_id, stock_request_id, product_variant_id, quantity, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, ?, 3, statement_timestamp(), statement_timestamp())`, [requestId, variantId]);
        const createTransferItem = async (number: number, status = "approved") => {
            const receiptId = await insert(`INSERT INTO transfer_receipts (store_id, stock_request_id, code, from_branch_id, to_branch_id, status, created_by_account_id, approved_by_account_id, approved_at, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, ?, ?, ?, ?, ?, ?, statement_timestamp(), statement_timestamp(), statement_timestamp())`, [requestId, `TREC-${number}-${token}`, supplierId, recipientId, status, accountId, accountId]);
            return insert(`INSERT INTO transfer_receipt_items (store_id, transfer_receipt_id, product_variant_id, quantity, created_at, updated_at) VALUES (${HAPPYSHOP}, ?, ?, 1, statement_timestamp(), statement_timestamp())`, [receiptId, variantId]);
        };
        const firstItemId = await createTransferItem(1);
        const secondItemId = await createTransferItem(2);
        const pendingItemId = await createTransferItem(3, "pending");
        return { token, accountId, supplierId, recipientId, variantId, inventoryId, firstItemId, secondItemId, pendingItemId };
    };

    it("holds supplier stock without dispatching it, and replays only the matching key", async () => {
        const data = await fixture(1);
        expect(await service.reserveTransferItem(shop, { transferItemId: data.pendingItemId, idempotencyKey: `pending-${data.token}` }))
            .toEqual({ kind: "transfer_item_not_approvable" });
        const key = `transfer-${data.token}`;
        const first = await service.reserveTransferItem(shop, { transferItemId: data.firstItemId, idempotencyKey: key });
        expect(first).toMatchObject({ kind: "reserved", quantity: 1 });
        expect(await service.reserveTransferItem(shop, { transferItemId: data.firstItemId, idempotencyKey: key }))
            .toEqual({ ...first, kind: "replayed" });
        expect(await service.reserveTransferItem(shop, { transferItemId: data.secondItemId, idempotencyKey: key }))
            .toEqual({ kind: "idempotency_conflict" });
        expect(await service.reserveTransferItem(shop, { transferItemId: data.firstItemId, idempotencyKey: `different-${data.token}` }))
            .toEqual({ kind: "already_reserved" });
        expect(await service.reserveTransferItem(shop, { transferItemId: data.secondItemId, idempotencyKey: `second-${data.token}` }))
            .toEqual({ kind: "insufficient_stock" });
        const rows = await sequelize.query<{ stock: number; holds: string; confirmed: string }>(
            `SELECT i.stock, (SELECT COUNT(*) FROM inventory_reservations r WHERE r.inventory_id = i.id AND r.status = 'active') AS holds,
                    (SELECT COUNT(*) FROM inventory_reservations r WHERE r.inventory_id = i.id AND r.confirmed_at IS NOT NULL AND r.expires_at IS NULL) AS confirmed
             FROM inventories i WHERE i.id = ?`,
            { replacements: [data.inventoryId], type: QueryTypes.SELECT },
        );
        expect(rows[0]).toEqual({ stock: 1, holds: "1", confirmed: "1" });
    });

    it("joins the receipt approval transaction so a rollback removes its hold", async () => {
        const data = await fixture(1);
        const key = `transfer-rollback-${data.token}`;
        const marker = Error("rollback approval");
        await expect(sequelize.transaction(async (transaction) => {
            const repository = new SequelizeInventoryTransferReservationV2Repository(createSalesV2Persistence(sequelize), transaction);
            expect(await repository.reserveTransferItem(shop, { transferItemId: serializeEntityId(data.firstItemId), idempotencyKey: key }))
                .toMatchObject({ kind: "reserved", quantity: 1 });
            throw marker;
        })).rejects.toBe(marker);
        const rows = await sequelize.query<{ count: string }>(
            "SELECT COUNT(*) AS count FROM inventory_reservations WHERE idempotency_key = ?",
            { replacements: [key], type: QueryTypes.SELECT },
        );
        expect(rows[0]?.count).toBe("0");
    });

    it("serializes two transfer approvals competing for the last unit", async () => {
        const data = await fixture(1);
        const results = await Promise.all([
            service.reserveTransferItem(shop, { transferItemId: data.firstItemId, idempotencyKey: `race-a-${data.token}` }),
            service.reserveTransferItem(shop, { transferItemId: data.secondItemId, idempotencyKey: `race-b-${data.token}` }),
        ]);
        expect(results.map((result) => result.kind).sort()).toEqual(["insufficient_stock", "reserved"]);
        const rows = await sequelize.query<{ holds: string; stock: number }>(
            `SELECT stock, (SELECT COUNT(*) FROM inventory_reservations r WHERE r.inventory_id = i.id AND r.status = 'active') AS holds
             FROM inventories i WHERE i.id = ?`,
            { replacements: [data.inventoryId], type: QueryTypes.SELECT },
        );
        expect(rows[0]).toEqual({ holds: "1", stock: 1 });
    });

    it("dispatches a confirmed source hold exactly once with a typed transfer movement", async () => {
        const data = await fixture(1);
        const hold = await service.reserveTransferItem(shop, { transferItemId: data.firstItemId,
            idempotencyKey: `dispatch-hold-${data.token}` });
        if (hold.kind !== "reserved") throw Error("Transfer hold fixture failed.");
        const repository = new SequelizeInventoryTransferDispatchV2Repository(createSalesV2Persistence(sequelize));
        const key = `dispatch-${data.token}`;
        const actorId = serializeEntityId(data.accountId);
        expect(await repository.dispatchTransferItem(shop, serializeEntityId(data.firstItemId), key, actorId))
            .toEqual({ kind: "transfer_item_not_dispatchable" });
        await sequelize.query("UPDATE transfer_receipts SET status = 'in_transit', dispatched_at = CURRENT_TIMESTAMP(3) WHERE id = (SELECT transfer_receipt_id FROM transfer_receipt_items WHERE id = ?)",
            { replacements: [data.firstItemId] });
        expect(await repository.dispatchTransferItem(shop, serializeEntityId(data.firstItemId), key, actorId))
            .toEqual({ kind: "dispatched", balanceAfter: 0 });
        expect(await repository.dispatchTransferItem(shop, serializeEntityId(data.firstItemId), key, actorId))
            .toEqual({ kind: "replayed", balanceAfter: 0 });
        await sequelize.query("UPDATE transfer_receipts SET status = 'in_transit', dispatched_at = CURRENT_TIMESTAMP(3) WHERE id = (SELECT transfer_receipt_id FROM transfer_receipt_items WHERE id = ?)",
            { replacements: [data.secondItemId] });
        expect(await repository.dispatchTransferItem(shop, serializeEntityId(data.secondItemId), key, actorId))
            .toEqual({ kind: "idempotency_conflict" });
        await sequelize.query("UPDATE transfer_receipts SET status = 'completed', completed_at = CURRENT_TIMESTAMP(3) WHERE id = (SELECT transfer_receipt_id FROM transfer_receipt_items WHERE id = ?)",
            { replacements: [data.firstItemId] });
        await sequelize.query("UPDATE stock_requests SET status = 'fulfilled' WHERE id = (SELECT tr.stock_request_id FROM transfer_receipts tr JOIN transfer_receipt_items ti ON ti.transfer_receipt_id = tr.id WHERE ti.id = ?)",
            { replacements: [data.firstItemId] });
        expect(await repository.dispatchTransferItem(shop, serializeEntityId(data.firstItemId), key, actorId))
            .toEqual({ kind: "replayed", balanceAfter: 0 });
        const rows = await sequelize.query<{ stock: number; status: string; movements: string; actorId: string }>(
            `SELECT i.stock, r.status,
                    (SELECT COUNT(*) FROM inventory_movements m WHERE m.transfer_receipt_item_id = ? AND m.quantity_delta = -1 AND m.reference_type = 'transfer_receipt') AS movements,
                    (SELECT created_by_account_id FROM inventory_movements m WHERE m.idempotency_key = ?) AS "actorId"
             FROM inventories i JOIN inventory_reservations r ON r.inventory_id = i.id
             WHERE i.id = ? AND r.id = ?`,
            { replacements: [data.firstItemId, key, data.inventoryId, hold.reservationId], type: QueryTypes.SELECT });
        expect(rows[0]).toEqual({ stock: 0, status: "consumed", movements: "1", actorId: data.accountId });
    });

    it("rolls back dispatch with its owner transaction", async () => {
        const data = await fixture(1);
        const hold = await service.reserveTransferItem(shop, { transferItemId: data.firstItemId,
            idempotencyKey: `dispatch-rollback-hold-${data.token}` });
        if (hold.kind !== "reserved") throw Error("Transfer hold fixture failed.");
        const key = `dispatch-rollback-${data.token}`;
        const marker = Error("rollback dispatch");
        await expect(sequelize.transaction(async (transaction) => {
            await sequelize.query("UPDATE transfer_receipts SET status = 'in_transit', dispatched_at = CURRENT_TIMESTAMP(3) WHERE id = (SELECT transfer_receipt_id FROM transfer_receipt_items WHERE id = ?)",
                { replacements: [data.firstItemId], transaction });
            const scoped = new SequelizeInventoryTransferDispatchV2Repository(createSalesV2Persistence(sequelize), transaction);
            expect(await scoped.dispatchTransferItem(shop, serializeEntityId(data.firstItemId), key, serializeEntityId(data.accountId)))
                .toEqual({ kind: "dispatched", balanceAfter: 0 });
            throw marker;
        })).rejects.toBe(marker);
        const rows = await sequelize.query<{ stock: number; status: string; movements: string }>(
            `SELECT i.stock, r.status, (SELECT COUNT(*) FROM inventory_movements WHERE idempotency_key = ?) AS movements
             FROM inventories i JOIN inventory_reservations r ON r.inventory_id = i.id WHERE r.id = ?`,
            { replacements: [key, hold.reservationId], type: QueryTypes.SELECT });
        expect(rows[0]).toEqual({ stock: 1, status: "active", movements: "0" });
    });

    it("serializes duplicate dispatch attempts without double-debiting stock", async () => {
        const data = await fixture(1);
        const hold = await service.reserveTransferItem(shop, { transferItemId: data.firstItemId,
            idempotencyKey: `dispatch-race-hold-${data.token}` });
        if (hold.kind !== "reserved") throw Error("Transfer hold fixture failed.");
        await sequelize.query("UPDATE transfer_receipts SET status = 'in_transit', dispatched_at = CURRENT_TIMESTAMP(3) WHERE id = (SELECT transfer_receipt_id FROM transfer_receipt_items WHERE id = ?)",
            { replacements: [data.firstItemId] });
        const repository = new SequelizeInventoryTransferDispatchV2Repository(createSalesV2Persistence(sequelize));
        const id = serializeEntityId(data.firstItemId);
        const actor = serializeEntityId(data.accountId);
        const key = `dispatch-race-${data.token}`;
        const results = await Promise.all([
            repository.dispatchTransferItem(shop, id, key, actor),
            repository.dispatchTransferItem(shop, id, key, actor),
        ]);
        expect(results.map((result) => result.kind).sort()).toEqual(["dispatched", "replayed"]);
        const rows = await sequelize.query<{ stock: number; movements: string }>(
            `SELECT stock, (SELECT COUNT(*) FROM inventory_movements WHERE idempotency_key = ?) AS movements
             FROM inventories WHERE id = ?`,
            { replacements: [key, data.inventoryId], type: QueryTypes.SELECT });
        expect(rows[0]).toEqual({ stock: 0, movements: "1" });
    });

    it("receives dispatched sellable stock at the destination exactly once", async () => {
        const data = await fixture(1);
        const hold = await service.reserveTransferItem(shop, { transferItemId: data.firstItemId,
            idempotencyKey: `receive-hold-${data.token}` });
        if (hold.kind !== "reserved") throw Error("Transfer hold fixture failed.");
        const id = serializeEntityId(data.firstItemId);
        const actor = serializeEntityId(data.accountId);
        const receiver = new SequelizeInventoryTransferReceiptV2Repository(createSalesV2Persistence(sequelize));
        expect(await receiver.receiveTransferItem(shop, id, `receive-${data.token}`, actor))
            .toEqual({ kind: "transfer_item_not_receivable" });
        await sequelize.query("UPDATE transfer_receipts SET status = 'in_transit', dispatched_at = CURRENT_TIMESTAMP(3) WHERE id = (SELECT transfer_receipt_id FROM transfer_receipt_items WHERE id = ?)",
            { replacements: [data.firstItemId] });
        const dispatcher = new SequelizeInventoryTransferDispatchV2Repository(createSalesV2Persistence(sequelize));
        expect((await dispatcher.dispatchTransferItem(shop, id, `receive-dispatch-${data.token}`, actor)).kind).toBe("dispatched");
        await sequelize.query("UPDATE transfer_receipt_items SET received_quantity = quantity WHERE id = ?",
            { replacements: [data.firstItemId] });
        await sequelize.query("UPDATE transfer_receipts SET status = 'completed', completed_at = CURRENT_TIMESTAMP(3) WHERE id = (SELECT transfer_receipt_id FROM transfer_receipt_items WHERE id = ?)",
            { replacements: [data.firstItemId] });
        const key = `receive-${data.token}`;
        expect(await receiver.receiveTransferItem(shop, id, key, actor)).toEqual({ kind: "received", balanceAfter: 1 });
        expect(await receiver.receiveTransferItem(shop, id, key, actor)).toEqual({ kind: "replayed", balanceAfter: 1 });
        expect(await receiver.receiveTransferItem(shop, id, `receive-again-${data.token}`, actor)).toEqual({ kind: "already_received" });
        const rows = await sequelize.query<{ stock: number; movements: string }>(
            `SELECT stock, (SELECT COUNT(*) FROM inventory_movements m WHERE m.transfer_receipt_item_id = ?
                AND m.quantity_delta = 1 AND m.branch_id = ? AND m.reference_type = 'transfer_receipt') AS movements
             FROM inventories WHERE branch_id = ? AND product_variant_id = ?`,
            { replacements: [data.firstItemId, data.recipientId, data.recipientId, data.variantId], type: QueryTypes.SELECT });
        expect(rows[0]).toEqual({ stock: 1, movements: "1" });
    });

    it("does not credit the destination without dispatch or with unresolved discrepancy", async () => {
        const data = await fixture(1);
        const hold = await service.reserveTransferItem(shop, { transferItemId: data.firstItemId,
            idempotencyKey: `receive-guard-hold-${data.token}` });
        if (hold.kind !== "reserved") throw Error("Transfer hold fixture failed.");
        await sequelize.query("UPDATE transfer_receipt_items SET received_quantity = quantity WHERE id = ?",
            { replacements: [data.firstItemId] });
        await sequelize.query("UPDATE transfer_receipts SET status = 'completed', completed_at = CURRENT_TIMESTAMP(3) WHERE id = (SELECT transfer_receipt_id FROM transfer_receipt_items WHERE id = ?)",
            { replacements: [data.firstItemId] });
        const repository = new SequelizeInventoryTransferReceiptV2Repository(createSalesV2Persistence(sequelize));
        const id = serializeEntityId(data.firstItemId);
        const actor = serializeEntityId(data.accountId);
        expect(await repository.receiveTransferItem(shop, id, `receive-guard-${data.token}`, actor))
            .toEqual({ kind: "source_not_dispatched" });
        await sequelize.query(
            `INSERT INTO inventory_movements (store_id, branch_id, product_variant_id, quantity_delta, balance_after,
                transfer_receipt_item_id, reason, reference_type, reference_id, idempotency_key,
                created_by_account_id, occurred_at, created_at)
             VALUES (${HAPPYSHOP}, ?, ?, -1, 0, ?, 'manual_adjustment', 'transfer_receipt',
                (SELECT transfer_receipt_id FROM transfer_receipt_items WHERE id = ?), ?, ?, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3))`,
            { replacements: [data.supplierId, data.variantId, data.firstItemId, data.firstItemId,
                `fake-dispatch-${data.token}`, data.accountId] },
        );
        expect(await repository.receiveTransferItem(shop, id, `receive-guard-${data.token}`, actor))
            .toEqual({ kind: "source_not_dispatched" });
        await sequelize.query("UPDATE transfer_receipt_items SET received_quantity = 0, lost_quantity = quantity, note = 'Missing in transit' WHERE id = ?",
            { replacements: [data.firstItemId] });
        expect(await repository.receiveTransferItem(shop, id, `receive-guard-${data.token}`, actor))
            .toEqual({ kind: "discrepancy_requires_approval" });
        const rows = await sequelize.query<{ count: string }>(
            "SELECT COUNT(*) AS count FROM inventories WHERE branch_id = ? AND product_variant_id = ?",
            { replacements: [data.recipientId, data.variantId], type: QueryTypes.SELECT });
        expect(rows[0]?.count).toBe("0");
    });

    it("rolls back the destination stock and movement with receipt completion", async () => {
        const data = await fixture(1);
        const hold = await service.reserveTransferItem(shop, { transferItemId: data.firstItemId,
            idempotencyKey: `receive-rollback-hold-${data.token}` });
        if (hold.kind !== "reserved") throw Error("Transfer hold fixture failed.");
        const id = serializeEntityId(data.firstItemId);
        const actor = serializeEntityId(data.accountId);
        await sequelize.query("UPDATE transfer_receipts SET status = 'in_transit', dispatched_at = CURRENT_TIMESTAMP(3) WHERE id = (SELECT transfer_receipt_id FROM transfer_receipt_items WHERE id = ?)",
            { replacements: [data.firstItemId] });
        const dispatcher = new SequelizeInventoryTransferDispatchV2Repository(createSalesV2Persistence(sequelize));
        expect((await dispatcher.dispatchTransferItem(shop, id, `receive-rollback-dispatch-${data.token}`, actor)).kind).toBe("dispatched");
        const marker = Error("rollback receipt");
        const key = `receive-rollback-${data.token}`;
        await expect(sequelize.transaction(async (transaction) => {
            await sequelize.query("UPDATE transfer_receipt_items SET received_quantity = quantity WHERE id = ?",
                { replacements: [data.firstItemId], transaction });
            await sequelize.query("UPDATE transfer_receipts SET status = 'completed', completed_at = CURRENT_TIMESTAMP(3) WHERE id = (SELECT transfer_receipt_id FROM transfer_receipt_items WHERE id = ?)",
                { replacements: [data.firstItemId], transaction });
            const scoped = new SequelizeInventoryTransferReceiptV2Repository(createSalesV2Persistence(sequelize), transaction);
            expect(await scoped.receiveTransferItem(shop, id, key, actor)).toEqual({ kind: "received", balanceAfter: 1 });
            throw marker;
        })).rejects.toBe(marker);
        const rows = await sequelize.query<{ stockRows: string; movements: string }>(
            `SELECT (SELECT COUNT(*) FROM inventories WHERE branch_id = ? AND product_variant_id = ?) AS "stockRows",
                    (SELECT COUNT(*) FROM inventory_movements WHERE idempotency_key = ?) AS movements`,
            { replacements: [data.recipientId, data.variantId, key], type: QueryTypes.SELECT });
        expect(rows[0]).toEqual({ stockRows: "0", movements: "0" });
    });

    it("serializes duplicate receipt attempts without double-crediting stock", async () => {
        const data = await fixture(1);
        const hold = await service.reserveTransferItem(shop, { transferItemId: data.firstItemId,
            idempotencyKey: `receive-race-hold-${data.token}` });
        if (hold.kind !== "reserved") throw Error("Transfer hold fixture failed.");
        const id = serializeEntityId(data.firstItemId);
        const actor = serializeEntityId(data.accountId);
        await sequelize.query("UPDATE transfer_receipts SET status = 'in_transit', dispatched_at = CURRENT_TIMESTAMP(3) WHERE id = (SELECT transfer_receipt_id FROM transfer_receipt_items WHERE id = ?)",
            { replacements: [data.firstItemId] });
        const dispatcher = new SequelizeInventoryTransferDispatchV2Repository(createSalesV2Persistence(sequelize));
        expect((await dispatcher.dispatchTransferItem(shop, id, `receive-race-dispatch-${data.token}`, actor)).kind).toBe("dispatched");
        await sequelize.query("UPDATE transfer_receipt_items SET received_quantity = quantity WHERE id = ?",
            { replacements: [data.firstItemId] });
        await sequelize.query("UPDATE transfer_receipts SET status = 'completed', completed_at = CURRENT_TIMESTAMP(3) WHERE id = (SELECT transfer_receipt_id FROM transfer_receipt_items WHERE id = ?)",
            { replacements: [data.firstItemId] });
        const receiver = new SequelizeInventoryTransferReceiptV2Repository(createSalesV2Persistence(sequelize));
        const key = `receive-race-${data.token}`;
        const outcomes = await Promise.all([
            receiver.receiveTransferItem(shop, id, key, actor), receiver.receiveTransferItem(shop, id, key, actor),
        ]);
        expect(outcomes.map((outcome) => outcome.kind).sort()).toEqual(["received", "replayed"]);
        const rows = await sequelize.query<{ stock: number; movements: string }>(
            `SELECT stock, (SELECT COUNT(*) FROM inventory_movements WHERE idempotency_key = ?) AS movements
             FROM inventories WHERE branch_id = ? AND product_variant_id = ?`,
            { replacements: [key, data.recipientId, data.variantId], type: QueryTypes.SELECT });
        expect(rows[0]).toEqual({ stock: 1, movements: "1" });
    });

    it("releases an approved source hold when its transfer is cancelled before dispatch", async () => {
        const data = await fixture(1);
        const hold = await service.reserveTransferItem(shop, { transferItemId: data.firstItemId,
            idempotencyKey: `release-transfer-hold-${data.token}` });
        if (hold.kind !== "reserved") throw Error("Transfer hold fixture failed.");
        const repository = new SequelizeInventoryTransferReleaseV2Repository(createSalesV2Persistence(sequelize));
        const id = serializeEntityId(data.firstItemId);
        expect(await repository.releaseCancelledTransferItem(shop, id)).toEqual({ kind: "transfer_not_cancelled" });
        await sequelize.query("UPDATE transfer_receipts SET status = 'cancelled' WHERE id = (SELECT transfer_receipt_id FROM transfer_receipt_items WHERE id = ?)",
            { replacements: [data.firstItemId] });
        expect(await repository.releaseCancelledTransferItem(shop, id)).toEqual({ kind: "released" });
        expect(await repository.releaseCancelledTransferItem(shop, id)).toEqual({ kind: "replayed" });
        const rows = await sequelize.query<{ stock: number; status: string; releasedAt: Date | null }>(
            "SELECT i.stock, r.status, r.released_at AS \"releasedAt\" FROM inventories i JOIN inventory_reservations r ON r.inventory_id = i.id WHERE r.id = ?",
            { replacements: [hold.reservationId], type: QueryTypes.SELECT });
        expect(rows[0]).toMatchObject({ stock: 1, status: "released" });
        expect(rows[0]?.releasedAt).not.toBeNull();
    });

    it("rolls back transfer hold release with receipt cancellation", async () => {
        const data = await fixture(1);
        const hold = await service.reserveTransferItem(shop, { transferItemId: data.firstItemId,
            idempotencyKey: `release-rollback-hold-${data.token}` });
        if (hold.kind !== "reserved") throw Error("Transfer hold fixture failed.");
        const marker = Error("rollback transfer cancellation");
        await expect(sequelize.transaction(async (transaction) => {
            await sequelize.query("UPDATE transfer_receipts SET status = 'cancelled' WHERE id = (SELECT transfer_receipt_id FROM transfer_receipt_items WHERE id = ?)",
                { replacements: [data.firstItemId], transaction });
            const scoped = new SequelizeInventoryTransferReleaseV2Repository(createSalesV2Persistence(sequelize), transaction);
            expect(await scoped.releaseCancelledTransferItem(shop, serializeEntityId(data.firstItemId)))
                .toEqual({ kind: "released" });
            throw marker;
        })).rejects.toBe(marker);
        const rows = await sequelize.query<{ status: string }>(
            "SELECT status FROM inventory_reservations WHERE id = ?",
            { replacements: [hold.reservationId], type: QueryTypes.SELECT });
        expect(rows[0]?.status).toBe("active");
    });
});
