import { serializeEntityId, type EntityId } from "../../../shared/contracts/database-scalars.js";
import { RequestProblem } from "../../../shared/http/data-endpoint.js";
import { canAccessBranch, hasStorePermission, type V2AccessContext } from "../../identity-access/application/access-context.js";
import type { StoreScope } from "../../stores/application/store-scope.js";

/** What staff can do with an order that is picked up. `cashReceived` is what they counted, or null when there is nothing to collect. */
export type LifecycleCommand =
    | { action: "confirm" } | { action: "ready" }
    | { action: "handover"; cashReceived: string | null }
    /** `exception` is for an order that was paid and cannot be handed over. */
    | { action: "exception" | "cancel"; reason: string };
export type OrderProgress = { id: EntityId; status: string; fulfillmentStatus: string; pickupDueAt: string | null };
export type OrderTarget = { orderId: EntityId; branchId: EntityId; actorAccountId: EntityId };

export interface OrderLifecycleRepository {
    findBranch: (scope: StoreScope, orderId: EntityId) => Promise<EntityId | null>;
    /** Does the whole step or nothing. Doing the same step again answers the same and changes nothing. */
    run: (scope: StoreScope, target: OrderTarget, command: LifecycleCommand) => Promise<OrderProgress>;
}

const forbidden = () => new RequestProblem(403, "FORBIDDEN");

/** Orders move on by the hands of the shop, never by those of a customer. */
export class OrderLifecycleService {
    constructor(private readonly dependencies: { orders: OrderLifecycleRepository }) {}

    async run(context: V2AccessContext, orderId: EntityId, command: LifecycleCommand): Promise<OrderProgress> {
        const everywhere = hasStorePermission(context, "order.manage.global");
        if (!everywhere && !context.grants.some(({ roleCode, scope, permissions }) => roleCode !== "CUSTOMER"
            && scope.type === "branch" && permissions.includes("order.manage.branch"))) throw forbidden();
        const branchId = await this.dependencies.orders.findBranch(context, orderId);
        if (!branchId) throw new RequestProblem(404, "ORDER_NOT_FOUND");
        if (!everywhere && !canAccessBranch(context, branchId, "order.manage.branch")) throw forbidden();
        return this.dependencies.orders.run(context, { orderId, branchId, actorAccountId: serializeEntityId(context.accountId) }, command);
    }
}
