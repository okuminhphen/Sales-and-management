import type { EntityId } from "../../../shared/contracts/database-scalars.js";
import type { StoreScope } from "../../stores/application/store-scope.js";

export type ExpiryCandidate = StoreScope & Readonly<{ reservationId: EntityId }>;

export interface InventoryReservationExpiryV2Repository {
    /** Looks across every shop; the answer names the shop that owns the hold. */
    findNextCandidate: (afterId: EntityId | null) => Promise<ExpiryCandidate | null>;
    expireCandidate: (scope: StoreScope, reservationId: EntityId) => Promise<{ kind: "expired" | "skipped" }>;
}

/** One worker serves every shop. Stop each batch after 50 candidates. Skipped holds remain active until payment is resolved. */
export class InventoryReservationExpiryV2Worker {
    private cursor: EntityId | null = null;

    constructor(private readonly dependencies: { repository: InventoryReservationExpiryV2Repository }) {}

    async runBatch() {
        const counts = { expired: 0, skipped: 0 };
        for (let n = 0; n < 50; n++) {
            const result = await this.step();
            if (result === "empty") return { ...counts, exhausted: true };
            counts[result]++;
        }
        return { ...counts, exhausted: false };
    }

    async runOnce(): Promise<boolean> {
        return await this.step() === "expired";
    }

    private async step(): Promise<"expired" | "skipped" | "empty"> {
        const candidate = await this.dependencies.repository.findNextCandidate(this.cursor);
        if (candidate === null) {
            this.cursor = null;
            return "empty";
        }
        this.cursor = candidate.reservationId;
        return (await this.dependencies.repository.expireCandidate(candidate, candidate.reservationId)).kind;
    }
}
