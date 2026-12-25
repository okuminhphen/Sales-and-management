import { z } from "zod";
import { reportDependencyFailure } from "../../../observability/dependency-failure.js";
import {
    hasStorePermission, hasPermission, type V2AccessContext,
} from "../../identity-access/application/access-context.js";
import {
    serializeEntityId, type EntityId, type Money,
} from "../../../shared/contracts/database-scalars.js";
import { visibleBranches } from "../../identity-access/application/visible-branches.js";
import type { VariantChoice } from "../../catalog/application/variant-choices.js";
import { entityId, type PaymentMode } from "./checkout.contract.js";
import type { StoreScope } from "../../stores/application/store-scope.js";

/** Which orders of the shop the caller may see. Null branches mean the whole shop, never another one. */
export type OrderVisibility = { customerId: EntityId | null; branchIds: readonly EntityId[] | null };
export type ShipmentSummary = {
    id: EntityId; provider: string; status: "pending" | "booked" | "shipping" | "delivered"
        | "failed" | "returning" | "returned" | "cancelled";
    trackingNumber: string | null; codAmount: Money;
    shippedAt: string | null; deliveredAt: string | null; returnedAt: string | null;
};
export type OrderSummary = {
    id: EntityId; code: string; customerId: EntityId | null; fulfillmentBranchId: EntityId;
    channel: "online" | "in_store"; fulfillmentType: "delivery" | "store_pickup" | "carry_out";
    fulfillmentStatus: string; status: string; subtotalAmount: Money; discountAmount: Money;
    shippingFee: Money; totalAmount: Money; customerName: string | null;
    customerEmail: string | null; customerPhone: string | null; placedAt: string;
    /** Null for an order from before the payment was agreed when ordering. */
    paymentMode: PaymentMode | null; pickupDueAt: string | null;
    shipment: ShipmentSummary | null;
    items: readonly { id: EntityId; productId: EntityId | null; skuSnapshot: string;
        productNameSnapshot: string; choices: readonly VariantChoice[]; imageSnapshot: unknown | null;
        quantity: number; unitPrice: Money;
        discountAmount: Money; lineTotal: Money }[];
};
export type OrderPage = { orders: readonly OrderSummary[]; page: number; limit: number; totalItems: number };

/** Why an order waits for somebody of the shop. */
const orderNeed = z.enum(["refund", "exception", "payment", "overdue", "confirm", "prepare"]);
export type OrderNeed = z.infer<typeof orderNeed>;
export const shopOrdersQuery = z.object({
    need: z.union([z.literal("any"), orderNeed]).optional(),
    status: z.enum(["pending", "confirmed", "completed", "cancelled"]).optional(),
    search: z.string().trim().max(100).default(""),
    branchId: entityId.optional(),
    page: z.coerce.number().int().min(1).max(100_000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
}).strict();
export type ShopOrdersQuery = z.infer<typeof shopOrdersQuery>;
/** `needs` counts everything that waits in the branches of the caller, whatever else the query asks for. */
export type ShopOrderPage = Omit<OrderPage, "orders"> & { orders: readonly (OrderSummary & { need: OrderNeed | null })[]; needs: Readonly<Record<OrderNeed, number>> };
export interface OrderQueryV2Repository {
    list: (scope: StoreScope, visible: OrderVisibility, page: number, limit: number) => Promise<OrderPage>;
    search: (scope: StoreScope, branchIds: readonly EntityId[] | null, query: ShopOrdersQuery) => Promise<ShopOrderPage>;
    detail: (scope: StoreScope, id: EntityId, visible: OrderVisibility) => Promise<OrderSummary | null>;
}
export type OrderListV2Result = { kind: "orders"; page: OrderPage }
    | { kind: "forbidden" | "invalid_order" | "order_unavailable" };
export type OrderDetailV2Result = { kind: "order"; order: OrderSummary }
    | { kind: "forbidden" | "invalid_order" | "order_not_found" | "order_unavailable" };

const pageIsValid = (page: number, limit: number): boolean =>
    Number.isSafeInteger(page) && page > 0 && Number.isSafeInteger(limit)
    && limit > 0 && limit <= 100 && Number.isSafeInteger((page - 1) * limit);

const canReadOwn = (context: V2AccessContext): boolean => Boolean(context.customerId)
    && (hasPermission(context, "order.read.own") || context.grants.some(grant =>
        grant.roleCode === "CUSTOMER" && grant.scope.type === "global"));

/** Read access is based on current DB grants; a CUSTOMER global role never grants all orders. */
export class OrderQueryV2Service {
    constructor(private readonly dependencies: { repository: OrderQueryV2Repository }) {}

    async listOwn(context: V2AccessContext, page: number, limit: number): Promise<OrderListV2Result> {
        if (!pageIsValid(page, limit)) return { kind: "invalid_order" };
        if (!canReadOwn(context)) return { kind: "forbidden" };
        return this.list(context, { customerId: serializeEntityId(context.customerId), branchIds: [] }, page, limit);
    }

    async listShop(context: V2AccessContext, query: ShopOrdersQuery): Promise<ShopOrderPage> {
        return this.dependencies.repository.search(context, visibleBranches(context, "order.read", query.branchId), query);
    }

    async detail(context: V2AccessContext, idInput: unknown): Promise<OrderDetailV2Result> {
        let id: EntityId;
        try { id = serializeEntityId(idInput); } catch { return { kind: "invalid_order" }; }
        const visible = this.visibility(context);
        if (visible.customerId === null && visible.branchIds?.length === 0) return { kind: "forbidden" };
        try {
            const order = await this.dependencies.repository.detail(context, id, visible);
            return order ? { kind: "order", order } : { kind: "order_not_found" };
        } catch (error) { reportDependencyFailure("commerce.order-query", error); return { kind: "order_unavailable" }; }
    }

    private visibility(context: V2AccessContext): OrderVisibility {
        if (hasStorePermission(context, "order.read.global")) return { customerId: null, branchIds: null };
        const customerId = canReadOwn(context)
            ? serializeEntityId(context.customerId) : null;
        const branchIds = new Set<EntityId>();
        for (const grant of context.grants) {
            if (grant.roleCode === "CUSTOMER" || grant.scope.type !== "branch"
                || !grant.permissions.includes("order.read.branch")) continue;
            try { branchIds.add(serializeEntityId(grant.scope.branchId)); } catch { /* Invalid grants are ignored. */ }
        }
        return { customerId, branchIds: [...branchIds] };
    }

    private async list(scope: StoreScope, visible: OrderVisibility, page: number, limit: number): Promise<OrderListV2Result> {
        try { return { kind: "orders", page: await this.dependencies.repository.list(scope, visible, page, limit) }; }
        catch (error) { reportDependencyFailure("commerce.order-query", error); return { kind: "order_unavailable" }; }
    }
}
