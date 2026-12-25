import { randomUUID } from "node:crypto";
import type { Response } from "supertest";
import type { V2Persistence } from "../../../src/database/v2/persistence.js";
import { orderBody, type PaymentMode } from "../../../src/modules/commerce/application/checkout.contract.js";
import { CheckoutService } from "../../../src/modules/commerce/application/checkout.service.js";
import { QuoteSigner } from "../../../src/modules/commerce/application/quote-signature.js";
import { SequelizeCheckoutRepository } from "../../../src/modules/commerce/persistence/checkout.repository.js";
import type { V2AccessContext } from "../../../src/modules/identity-access/application/access-context.js";
import { serializeEntityId } from "../../../src/shared/contracts/database-scalars.js";
import { RequestProblem } from "../../../src/shared/http/data-endpoint.js";

export type TestOrder = { checkoutKey: string; branchId: string; recipientName: string; recipientPhone: string; voucherCode: string | null;
    items: { variantId: string; quantity: number }[]; paymentMode?: PaymentMode };
export type TestOrderResult = { kind: "created" | "replayed"; orderId: string } | { kind: string };

/**
 * Places orders without asking for a quote first, for tests about what happens to an order later. An order nobody can
 * price still goes through, with a quote that means nothing, so the refusal comes from placing it.
 */
export const createTestCheckout = (persistence: V2Persistence) => {
    const checkout = new SequelizeCheckoutRepository(persistence);
    const quotes = new QuoteSigner("test-quotes");
    const service = new CheckoutService({ checkout, quotes, takesVnPay: async () => true, isOpen: async () => true });
    return {
        async order(buyer: V2AccessContext, { paymentMode, ...rest }: TestOrder): Promise<TestOrderResult> {
            const order = orderBody.parse({ ...rest, paymentMode: paymentMode ?? "vnpay", quoteToken: `1000000000.${"A".repeat(43)}` });
            const who = { accountId: serializeEntityId(buyer.accountId), customerId: serializeEntityId(buyer.customerId) };
            try {
                const before = await checkout.findPlaced(buyer, { ...order, ...who }).catch(() => null);
                const prices = await checkout.price(buyer, who, order).catch(() => null);
                if (prices) order.quoteToken = quotes.sign({ ...who, storeId: buyer.storeId, branchId: order.branchId,
                    voucherCode: order.voucherCode, prices }, quotes.expiry());
                if (!paymentMode && prices?.totalAmount === "0.0000") order.paymentMode = "none";
                return { kind: before ? "replayed" : "created", orderId: (await service.place(buyer, order)).id };
            } catch (error) {
                if (error instanceof RequestProblem) return { kind: error.code };
                throw error;
            }
        },
    };
};
export type TestCheckout = ReturnType<typeof createTestCheckout>;

type Answer = Pick<Response, "status" | "body">;
/** Asks for a quote and orders with it, the way the page of a shop does. Answers with the first refusal, or with the order. */
export const buyOverHttp = async (post: (path: string, body: object) => PromiseLike<Answer>, order: Omit<TestOrder, "checkoutKey" | "recipientName" | "recipientPhone" | "voucherCode">
    & Partial<TestOrder>): Promise<Answer> => {
    const { branchId, items, voucherCode = null } = order;
    const quoted = await post("/checkout/quotes", { branchId, items, voucherCode });
    if (quoted.status !== 200) return quoted;
    return post("/orders", { checkoutKey: randomUUID(), recipientName: "Lan", recipientPhone: "0900000000", voucherCode,
        paymentMode: quoted.body.data.paymentModes[0], ...order, quoteToken: quoted.body.data.quoteToken });
};
