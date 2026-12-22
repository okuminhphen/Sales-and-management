import { isRetryableV2TransactionError } from "../../../database/v2/transaction-retry.js";
import { serializeEntityId, type EntityId } from "../../../shared/contracts/database-scalars.js";
import type { StoreScope } from "../../stores/application/store-scope.js";

export type ReserveTransferItemInput = { transferItemId: EntityId; idempotencyKey: string };
export type ReserveTransferItemOutcome =
    | { kind: "reserved" | "replayed"; reservationId: EntityId; quantity: number }
    | { kind: "transfer_item_not_approvable" | "insufficient_stock" | "already_reserved" | "idempotency_conflict" };
export interface InventoryTransferReservationV2Repository {
    reserveTransferItem: (scope: StoreScope, input: ReserveTransferItemInput) => Promise<ReserveTransferItemOutcome>;
}
export type ReserveTransferItemResult = ReserveTransferItemOutcome
    | { kind: "invalid_reservation_input" | "inventory_unavailable" };

/** Called inside the transfer approval transaction, after its authorization and quantity checks. */
export class InventoryTransferReservationV2Service {
    constructor(private readonly dependencies: { repository: InventoryTransferReservationV2Repository }) {}

    async reserveTransferItem(scope: StoreScope, input: { transferItemId: unknown; idempotencyKey: unknown }): Promise<ReserveTransferItemResult> {
        let transferItemId: EntityId;
        try { transferItemId = serializeEntityId(input.transferItemId); }
        catch { return { kind: "invalid_reservation_input" }; }
        if (typeof input.idempotencyKey !== "string" || !/^[A-Za-z0-9._:-]{1,191}$/.test(input.idempotencyKey)) {
            return { kind: "invalid_reservation_input" };
        }
        try {
            return await this.dependencies.repository.reserveTransferItem(scope, {
                transferItemId, idempotencyKey: input.idempotencyKey as string,
            });
        } catch (error) {
            // The receipt approval owns the transaction and must restart as one unit.
            if (isRetryableV2TransactionError(error)) throw error;
            return { kind: "inventory_unavailable" };
        }
    }
}
