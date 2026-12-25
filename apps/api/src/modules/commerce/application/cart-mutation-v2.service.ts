import { reportDependencyFailure } from "../../../observability/dependency-failure.js";
import type { V2AccessContext } from "../../identity-access/application/access-context.js";
import { serializeEntityId, type EntityId } from "../../../shared/contracts/database-scalars.js";
import type { StoreScope } from "../../stores/application/store-scope.js";

/** `quantity` is what the customer wants to have, `from` what the customer was looking at. A line that does not exist counts as 0. */
export type SetCartLineInput = { variantId: unknown; quantity: unknown; from: unknown };
export type SetCartLineOutcome =
    | { kind: "set"; quantity: number }
    | { kind: "cart_changed" }
    | { kind: "variant_unavailable" };
export type SetCartLineResult = SetCartLineOutcome
    | { kind: "customer_profile_required" }
    | { kind: "invalid_cart_item" }
    | { kind: "cart_unavailable" };
export type RemoveCartItemInput = { cartItemId: unknown };
export type RemoveCartItemOutcome = { kind: "removed" } | { kind: "item_not_found" };
export type RemoveCartItemResult = RemoveCartItemOutcome
    | { kind: "customer_profile_required" }
    | { kind: "invalid_cart_item" }
    | { kind: "cart_unavailable" };
export interface CartMutationV2Repository {
    set: (scope: StoreScope, customerId: EntityId, variantId: EntityId, quantity: number, from: number) => Promise<SetCartLineOutcome>;
    remove: (scope: StoreScope, customerId: EntityId, cartItemId: EntityId) => Promise<RemoveCartItemOutcome>;
}

const isQuantity = (quantity: unknown, least: number): quantity is number =>
    typeof quantity === "number" && Number.isInteger(quantity)
    && quantity >= least && quantity <= 2_147_483_647;

/** Changes the reusable cart of a DB-derived customer. Stock and price are checked at checkout. */
export class CartMutationV2Service {
    constructor(private readonly dependencies: { repository: CartMutationV2Repository }) {}

    /** Safe to send again: a command that was already carried out answers the same and changes nothing. */
    async set(context: V2AccessContext, input: SetCartLineInput): Promise<SetCartLineResult> {
        if (!context.customerId) return { kind: "customer_profile_required" };
        const { quantity, from } = input;
        if (!isQuantity(quantity, 1) || !isQuantity(from, 0)) return { kind: "invalid_cart_item" };
        let variantId: EntityId;
        try {
            variantId = serializeEntityId(input.variantId);
        } catch {
            return { kind: "invalid_cart_item" };
        }
        try {
            return await this.dependencies.repository.set(context, serializeEntityId(context.customerId), variantId, quantity, from);
        } catch (error) { reportDependencyFailure("commerce.cart-mutation", error);
            return { kind: "cart_unavailable" };
        }
    }

    async remove(context: V2AccessContext, input: RemoveCartItemInput): Promise<RemoveCartItemResult> {
        if (!context.customerId) return { kind: "customer_profile_required" };
        let cartItemId: EntityId;
        try {
            cartItemId = serializeEntityId(input.cartItemId);
        } catch {
            return { kind: "invalid_cart_item" };
        }
        try {
            return await this.dependencies.repository.remove(
                context, serializeEntityId(context.customerId), cartItemId,
            );
        } catch (error) { reportDependencyFailure("commerce.cart-mutation", error);
            return { kind: "cart_unavailable" };
        }
    }
}
