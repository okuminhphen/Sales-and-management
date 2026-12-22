import type { EntityId } from "../../../shared/contracts/database-scalars.js";
import type { StoreScope } from "../../stores/application/store-scope.js";

/** Translates the old product/size pair at the compatibility boundary. */
export interface CartVariantV2Resolver {
    findActiveId: (scope: StoreScope, productId: EntityId, sizeId: EntityId) => Promise<EntityId | null>;
}
