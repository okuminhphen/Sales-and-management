import type { EntityId, Money } from "../../../shared/contracts/database-scalars.js";
import { serializeEntityId } from "../../../shared/contracts/database-scalars.js";
import { RequestProblem } from "../../../shared/http/data-endpoint.js";
import { canAccessBranch, hasStorePermission, type V2AccessContext } from "../../identity-access/application/access-context.js";
import type { StoreScope } from "../../stores/application/store-scope.js";

/** The shop sends the money back itself. `reference` is the number of that transfer. */
export type Refund = { id: EntityId; paymentId: EntityId; status: string; amount: Money; reason: string; reference: string | null;
    createdAt: string; completedAt: string | null };
export type PaymentRecord = { id: EntityId; provider: string; status: string; amount: Money; transactionId: string | null;
    createdAt: string; paidAt: string | null; refunds: Refund[] };
type By = { actorAccountId: EntityId };

export interface RefundRepository {
    findBranch: (scope: StoreScope, orderId: EntityId) => Promise<EntityId | null>;
    paymentsOf: (scope: StoreScope, orderId: EntityId) => Promise<PaymentRecord[]>;
    /** Stops the order, and answers the refund that is already open when there is one. */
    open: (scope: StoreScope, input: By & { paymentId: EntityId; reason: string }) => Promise<Refund>;
    /** Cancels the order too, once the shop keeps none of the money. */
    complete: (scope: StoreScope, input: By & { refundId: EntityId; reference: string }) => Promise<Refund>;
    cancel: (scope: StoreScope, input: { refundId: EntityId }) => Promise<Refund>;
}

const forbidden = () => new RequestProblem(403, "FORBIDDEN");

/** Only the owner gives money back. The people of the branch may see what was paid. */
export class RefundService {
    constructor(private readonly dependencies: { refunds: RefundRepository }) {}

    async paymentsOf(context: V2AccessContext, orderId: EntityId): Promise<{ payments: PaymentRecord[] }> {
        const everywhere = hasStorePermission(context, "order.read.global");
        if (!everywhere && !context.grants.some(({ roleCode, scope, permissions }) => roleCode !== "CUSTOMER"
            && scope.type === "branch" && permissions.includes("order.read.branch"))) throw forbidden();
        const branchId = await this.dependencies.refunds.findBranch(context, orderId);
        if (!branchId) throw new RequestProblem(404, "ORDER_NOT_FOUND");
        if (!everywhere && !canAccessBranch(context, branchId, "order.read.branch")) throw forbidden();
        return { payments: await this.dependencies.refunds.paymentsOf(context, orderId) };
    }

    async open(context: V2AccessContext, paymentId: EntityId, reason: string): Promise<Refund> {
        return this.dependencies.refunds.open(context, { paymentId, reason, actorAccountId: this.owner(context) });
    }

    async complete(context: V2AccessContext, refundId: EntityId, reference: string): Promise<Refund> {
        return this.dependencies.refunds.complete(context, { refundId, reference, actorAccountId: this.owner(context) });
    }

    async cancel(context: V2AccessContext, refundId: EntityId): Promise<Refund> {
        this.owner(context);
        return this.dependencies.refunds.cancel(context, { refundId });
    }

    private owner(context: V2AccessContext): EntityId {
        if (!hasStorePermission(context, "refund.approve.global")) throw forbidden();
        return serializeEntityId(context.accountId);
    }
}
