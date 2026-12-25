import { QueryTypes } from "sequelize";
import type { V2Persistence } from "../../../database/v2/persistence.js";
import { retryV2Transaction } from "../../../database/v2/transaction-retry.js";
import { serializeDatabaseEntityId, type EntityId } from "../../../shared/contracts/database-scalars.js";
import type { ExpiryCandidate, InventoryReservationExpiryV2Repository } from "../../inventory-transfer/application/inventory-reservation-expiry-v2.worker.js";
import type { StoreScope } from "../../stores/application/store-scope.js";
import { LockedOrder } from "./order-lifecycle.repository.js";

/** Cancels orders nobody confirmed or paid while their goods were held. It looks without locks and decides again under them. */
export class SequelizeOrderExpiryRepository implements InventoryReservationExpiryV2Repository {
    constructor(private readonly persistence: V2Persistence) {}

    async findNextCandidate(afterId: EntityId | null): Promise<ExpiryCandidate | null> {
        const [hold] = await this.persistence.sequelize.query<{ id: unknown; storeId: string }>(
            `/* every shop: one worker cancels late orders for all of them */
             SELECT id, store_id AS "storeId" FROM inventory_reservations
             WHERE id > ? AND order_item_id IS NOT NULL AND status = 'active' AND expires_at <= CURRENT_TIMESTAMP(3)
             ORDER BY id LIMIT 1`,
            { replacements: [afterId ?? "0"], type: QueryTypes.SELECT });
        return hold ? { storeId: hold.storeId, reservationId: serializeDatabaseEntityId(hold.id) } : null;
    }

    expireCandidate(scope: StoreScope, reservationId: EntityId): Promise<{ kind: "expired" | "skipped" }> {
        return retryV2Transaction(() => this.persistence.inTransaction(async (transaction) => {
            const [source] = await this.persistence.sequelize.query<{ orderId: unknown }>(
                `SELECT i.order_id AS "orderId" FROM inventory_reservations r JOIN order_items i ON i.store_id = r.store_id AND i.id = r.order_item_id
                 WHERE r.id = ? AND r.store_id = ?`, { replacements: [reservationId, scope.storeId], transaction, type: QueryTypes.SELECT });
            if (!source) return { kind: "skipped" };
            const order = await LockedOrder.load(this.persistence, transaction, scope, serializeDatabaseEntityId(source.orderId));
            const hold = order.holds.find(({ id }) => serializeDatabaseEntityId(id) === reservationId);
            // Before there were payment modes a free order looked like any other. The shop decides about those.
            const oldAndFree = order.row.paymentMode === null && order.free;
            if (!order.is("pending/unfulfilled") || !order.neverPaid || oldAndFree || !hold || hold.status !== "active" || !hold.late) return { kind: "skipped" };
            await order.cancel(null, "Hết hạn giữ hàng", "expired");
            return { kind: "expired" };
        }));
    }
}
