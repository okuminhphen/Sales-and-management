import type { V2AccessContext } from "../../identity-access/application/access-context.js";
import type { StoreScope } from "../../stores/application/store-scope.js";
import { serializeEntityId, type EntityId } from "../../../shared/contracts/database-scalars.js";

export type FavoriteProduct = { id: EntityId; name: string; price: string; images: string[] };
export interface FavoritesRepository {
    set(scope: StoreScope, customerId: EntityId, productId: EntityId, liked: boolean): Promise<boolean | null>;
    list(scope: StoreScope, customerId: EntityId, page: number, limit: number): Promise<{ items: FavoriteProduct[]; totalItems: number }>;
}
export class FavoritesV2Service {
    constructor(private readonly repository: FavoritesRepository) {}
    async set(context: V2AccessContext, productId: unknown, liked: unknown) {
        if (!context.customerId) return { kind: "customer_required" } as const;
        if (typeof liked !== "boolean") return { kind: "invalid_input" } as const;
        let id: EntityId;
        try { id = serializeEntityId(productId); } catch { return { kind: "invalid_input" } as const; }
        try {
            const result = await this.repository.set(context, serializeEntityId(context.customerId), id, liked);
            return result === null ? { kind: "not_found" } as const : { kind: "updated", liked: result } as const;
        } catch { return { kind: "unavailable" } as const; }
    }
    async list(context: V2AccessContext, page: number, limit: number) {
        if (!context.customerId) return { kind: "customer_required" } as const;
        if (!Number.isSafeInteger(page) || page < 1 || page > 1_000_000 || !Number.isInteger(limit) || limit < 1 || limit > 100) return { kind: "invalid_input" } as const;
        try { return { kind: "listed", ...await this.repository.list(context, serializeEntityId(context.customerId), page, limit) } as const; }
        catch { return { kind: "unavailable" } as const; }
    }
}
