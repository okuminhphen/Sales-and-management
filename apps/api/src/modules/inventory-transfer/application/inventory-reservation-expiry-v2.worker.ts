import type { EntityId } from "../../../shared/contracts/database-scalars.js";
import type { StoreScope } from "../../stores/application/store-scope.js";

export type ExpiryCandidate = StoreScope & Readonly<{ reservationId: EntityId }>;

export interface InventoryReservationExpiryV2Repository {
    /** Looks across every shop; the answer names the shop that owns the hold. */
    findNextCandidate: (afterId: EntityId | null) => Promise<ExpiryCandidate | null>;
    expireCandidate: (scope: StoreScope, reservationId: EntityId) => Promise<{ kind: "expired" | "skipped" }>;
}

/** One worker serves every shop. One bounded candidate per call. Skipped holds remain active until payment is resolved. */
export class InventoryReservationExpiryV2Worker {
    private cursor: EntityId | null = null;

    constructor(private readonly dependencies: { repository: InventoryReservationExpiryV2Repository }) {}

    async runOnce(): Promise<boolean> {
        const candidate = await this.dependencies.repository.findNextCandidate(this.cursor);
        if (candidate === null) {
            this.cursor = null;
            return false;
        }
        this.cursor = candidate.reservationId;
        return (await this.dependencies.repository.expireCandidate(candidate, candidate.reservationId)).kind === "expired";
    }
}
