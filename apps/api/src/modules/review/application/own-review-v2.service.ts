import type { V2AccessContext } from "../../identity-access/application/access-context.js";
import type { StoreScope } from "../../stores/application/store-scope.js";
import { serializeEntityId, type EntityId } from "../../../shared/contracts/database-scalars.js";

export type OwnReview = { id: EntityId; rating: number; comment: string };
export interface OwnReviewRepository {
    find(scope: StoreScope, customerId: EntityId, productId: EntityId): Promise<OwnReview | null>;
    update(scope: StoreScope, customerId: EntityId, reviewId: EntityId, rating: number, comment: string): Promise<boolean>;
    remove(scope: StoreScope, customerId: EntityId, reviewId: EntityId): Promise<boolean>;
}
export class OwnReviewV2Service {
    constructor(private readonly repository: OwnReviewRepository) {}
    async execute(context: V2AccessContext, operation: "read" | "update" | "delete", rawId: unknown, input?: { rating: unknown; comment: unknown }) {
        if (!context.customerId) return { kind: "customer_required" } as const;
        let id: EntityId;
        try { id = serializeEntityId(rawId); } catch { return { kind: "invalid_input" } as const; }
        if (operation === "update" && (!input || typeof input.rating !== "number" || !Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5 || typeof input.comment !== "string" || !input.comment.trim() || input.comment.trim().length > 2000)) return { kind: "invalid_input" } as const;
        try {
            const owner = serializeEntityId(context.customerId);
            if (operation === "read") return { kind: "read", review: await this.repository.find(context, owner, id) } as const;
            const changed = operation === "delete" ? await this.repository.remove(context, owner, id) : await this.repository.update(context, owner, id, input!.rating as number, (input!.comment as string).trim());
            return changed ? { kind: "changed" } as const : { kind: "not_found" } as const;
        } catch { return { kind: "unavailable" } as const; }
    }
}
