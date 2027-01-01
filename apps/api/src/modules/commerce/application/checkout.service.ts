import { RequestProblem } from "../../../shared/http/data-endpoint.js";
import { serializeEntityId, type EntityId, type Money } from "../../../shared/contracts/database-scalars.js";
import type { V2AccessContext } from "../../identity-access/application/access-context.js";
import type { StoreScope } from "../../stores/application/store-scope.js";
import type { Buyer, OrderInput, PaymentMode, PickupChoice, Prices, Quote, QuoteInput } from "./checkout.contract.js";
import type { QuoteSigner } from "./quote-signature.js";

const MINUTE = 60_000;
/** A gateway answers within minutes. Somebody at the shop needs longer to confirm an order that is paid at the counter. */
const holdFor: Record<PaymentMode, number> = { vnpay: 15 * MINUTE, cash_pickup: 120 * MINUTE, none: 120 * MINUTE };

const modesFor = (total: Money, vnPay: boolean): readonly PaymentMode[] =>
    total === "0.0000" ? ["none"] : vnPay ? ["cash_pickup", "vnpay"] : ["cash_pickup"];

export type NewOrder = OrderInput & Buyer & { holdUntil: Date };
export interface CheckoutRepository {
    price: (scope: StoreScope, buyer: Buyer, input: QuoteInput) => Promise<Prices>;
    pickupChoices: (scope: StoreScope, items: QuoteInput["items"]) => Promise<PickupChoice[]>;
    /** The order an earlier attempt with this key made. Fails when that attempt asked for something else. */
    findPlaced: (scope: StoreScope, order: OrderInput & Buyer) => Promise<EntityId | null>;
    /** Prices, claims and holds everything in one transaction. `accept` refuses the prices by throwing. */
    place: (scope: StoreScope, order: NewOrder, accept: (prices: Prices) => void) => Promise<EntityId>;
}

export class CheckoutService {
    private readonly now: () => Date;

    constructor(private readonly dependencies: { checkout: CheckoutRepository; quotes: QuoteSigner;
        takesVnPay: (scope: StoreScope) => Promise<boolean>;
        isOpen: (storeId: string) => Promise<boolean>; now?: () => Date }) {
        this.now = dependencies.now ?? (() => new Date());
    }

    async quote(context: V2AccessContext, input: QuoteInput): Promise<Quote> {
        const buyer = this.buyerOf(context);
        await this.requireOpen(context);
        const { checkout, takesVnPay } = this.dependencies;
        const [{ lines, voucherUpdatedAt, ...amounts }, branches, vnPay] = await Promise.all([
            checkout.price(context, buyer, input), checkout.pickupChoices(context, input.items), takesVnPay(context)]);
        const expiresAt = this.dependencies.quotes.expiry();
        const { branchId } = input;
        if (branchId !== null) {
            const branch = branches.find(({ id }) => id === branchId);
            if (!branch) throw new RequestProblem(409, "BRANCH_UNAVAILABLE");
            if (branch.missing.length > 0) throw outOfStock(input.items, branch.missing);
        }
        return {
            quoteToken: branchId === null ? null : this.dependencies.quotes.sign(
                { ...buyer, storeId: context.storeId, branchId, voucherCode: input.voucherCode, prices: { lines, voucherUpdatedAt, ...amounts } }, expiresAt),
            expiresAt: expiresAt.toISOString(),
            items: lines.map(({ variantId, unitPrice, quantity, lineTotal }) => ({ variantId, unitPrice, quantity, lineTotal })),
            ...amounts, paymentModes: modesFor(amounts.totalAmount, vnPay), branches,
        };
    }

    async place(context: V2AccessContext, input: OrderInput): Promise<{ id: EntityId; paymentMode: PaymentMode }> {
        const { checkout, quotes } = this.dependencies;
        const buyer = this.buyerOf(context);
        const order = { ...input, ...buyer };
        // An answer that got lost is given again, even when the quote has expired or the shop has closed since.
        const placed = await checkout.findPlaced(context, order);
        if (placed) return { id: placed, paymentMode: input.paymentMode };
        await this.requireOpen(context);
        const vnPay = await this.dependencies.takesVnPay(context);
        const id = await checkout.place(context, { ...order, holdUntil: new Date(this.now().getTime() + holdFor[input.paymentMode]) }, (prices) => {
            const verdict = quotes.check(input.quoteToken, { ...buyer, storeId: context.storeId, branchId: input.branchId, voucherCode: input.voucherCode, prices });
            if (verdict !== "valid") throw new RequestProblem(409, verdict === "expired" ? "QUOTE_EXPIRED" : "PRICE_CHANGED");
            if (!modesFor(prices.totalAmount, vnPay).includes(input.paymentMode)) throw new RequestProblem(409, "PAYMENT_MODE_UNAVAILABLE");
        });
        return { id, paymentMode: input.paymentMode };
    }

    private buyerOf(context: V2AccessContext): Buyer {
        if (!context.customerId) throw new RequestProblem(403, "CUSTOMER_PROFILE_REQUIRED");
        return { accountId: serializeEntityId(context.accountId), customerId: serializeEntityId(context.customerId) };
    }

    /** The public address of a closed shop refuses these calls already. The address for staff does not. */
    private async requireOpen({ storeId }: StoreScope): Promise<void> {
        if (!(await this.dependencies.isOpen(storeId))) throw new RequestProblem(404, "STORE_CLOSED");
    }
}

export const outOfStock = (items: QuoteInput["items"], missing: readonly EntityId[]): RequestProblem => new RequestProblem(409, "OUT_OF_STOCK",
    items.flatMap(({ variantId }, index) => missing.includes(variantId) ? [{ path: ["items", index], code: "out_of_stock" }] : []));
