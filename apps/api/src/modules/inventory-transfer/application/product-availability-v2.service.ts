import { reportDependencyFailure } from "../../../observability/dependency-failure.js";
import { serializeEntityId, type EntityId } from "../../../shared/contracts/database-scalars.js";
import type { StoreScope } from "../../stores/application/store-scope.js";

export type PublicVariantAvailability = { variantId: EntityId; available: number };
export interface ProductAvailabilityV2Repository {
    list(scope: StoreScope, productId: EntityId): Promise<readonly PublicVariantAvailability[] | null>;
}
export type ProductAvailabilityResult =
    | { kind: "availability"; variants: readonly PublicVariantAvailability[] }
    | { kind: "invalid_product_id" | "product_not_found" | "availability_unavailable" };

/** Indicative availability only; checkout owns locking and reservation. */
export class ProductAvailabilityV2Service {
    constructor(private readonly repository: ProductAvailabilityV2Repository) {}

    async get(scope: StoreScope, input: unknown): Promise<ProductAvailabilityResult> {
        let productId: EntityId;
        try { productId = serializeEntityId(input); }
        catch { return { kind: "invalid_product_id" }; }
        try {
            const variants = await this.repository.list(scope, productId);
            return variants === null ? { kind: "product_not_found" } : { kind: "availability", variants };
        } catch (error) { reportDependencyFailure("inventory-transfer.product-availability", error); return { kind: "availability_unavailable" }; }
    }
}
