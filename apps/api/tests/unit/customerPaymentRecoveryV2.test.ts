import { describe, expect, it, vi } from "vitest";
import { VnPayGatewayV2 } from "../../src/infrastructure/payment/vnpay-gateway-v2.js";
import { VnPayPaymentRequestV2Service } from "../../src/modules/payment/application/vnpay-payment-request-v2.service.js";
import { PaymentStatusV2Service } from "../../src/modules/payment/application/payment-status-v2.service.js";
import type { OrderSummary } from "../../src/modules/commerce/application/order-query-v2.service.js";
import type { V2AccessContext } from "../../src/modules/identity-access/application/access-context.js";
import { serializeEntityId, serializeMoney } from "../../src/shared/contracts/database-scalars.js";
import { oneMerchant } from "../support/oneMerchant.js";

const context: V2AccessContext = { accountId: "1", storeId: "1", customerId: "10", employeeId: null, grants: [] };
const now = new Date("2026-10-23T00:10:00.000Z");
const gateway = new VnPayGatewayV2({ tmnCode: "TEST", hashSecret: "test-only-recovery-secret",
    paymentUrl: "https://pay.example.test/pay", returnUrl: "https://shop.example.test/return" });
const attempt = { kind: "replayed" as const, paymentId: serializeEntityId("42"), merchantReference: "vnpay:9:original-key",
    amount: serializeMoney("100000"), status: "pending" as const, createdAt: new Date("2026-10-23T00:00:00.000Z") };
const order = { id: serializeEntityId("9"), customerId: serializeEntityId("10"), totalAmount: serializeMoney("100000"),
    channel: "online", status: "pending", fulfillmentStatus: "unfulfilled" } as OrderSummary;
const pending = { status: "pending", amount: "100000.0000", provider: "vnpay", merchantReference: "vnpay:9:original-key",
    createdAt: new Date("2026-10-23T00:00:00.000Z") };
type Payment = typeof pending;
const readStatus = (payments: Partial<Payment>[] = [], refunds: { status: string; amount: string }[] = [],
    overrides: Partial<OrderSummary> = {}, actor = context) => new PaymentStatusV2Service({
    orders: { detail: async () => ({ kind: "order", order: { ...order, ...overrides } }) },
    repository: { read: async () => ({ payments: payments as Payment[], refunds }) }, now: () => now,
}).read(actor, "9");

describe("customer payment recovery decisions", () => {
    it.each(["failed", "cancelled"] as const)("distinguishes a definitive %s attempt from uncertainty", async status => {
        const reserve = vi.fn().mockResolvedValue({ ...attempt, status });
        const createPaymentUrl = vi.fn();
        const service = new VnPayPaymentRequestV2Service({ attempts: { reserve }, gateways: oneMerchant({ createPaymentUrl }), now: () => now });
        expect(await service.create(context, { orderId: "9", requestKey: "original-key", clientIp: "127.0.0.1" }))
            .toEqual({ kind: "payment_attempt_failed" });
        expect(createPaymentUrl).not.toHaveBeenCalled();
    });

    it.each(["pending", "processing", "completed"] as const)("does not convert %s into a retryable failure", async status => {
        const reserve = vi.fn().mockResolvedValue({ ...attempt, status });
        const service = new VnPayPaymentRequestV2Service({ attempts: { reserve }, gateways: oneMerchant(gateway), now: () => now });
        expect(await service.create(context, { orderId: "9", requestKey: "original-key", clientIp: "127.0.0.1" }))
            .toMatchObject({ kind: status === "pending" ? "redirect" : "payment_in_progress" });
    });

    it.each(["2026-10-22T00:00:00.000Z", "2026-10-22T23:55:00.000Z"])("never returns a redirect expired at %s", async createdAt => {
        const reserve = vi.fn().mockResolvedValue({ ...attempt, createdAt: new Date(createdAt) });
        const service = new VnPayPaymentRequestV2Service({ attempts: { reserve }, gateways: oneMerchant(gateway), now: () => now });
        expect(await service.create(context, { orderId: "9", requestKey: "original-key", clientIp: "127.0.0.1" }))
            .toEqual({ kind: "payment_redirect_expired" });
        expect(reserve).toHaveBeenCalledTimes(1);
    });

    it("confirms a zero-balance order without a payment and never offers a new provider attempt", async () => {
        expect(await readStatus([], [], { totalAmount: serializeMoney("0") })).toMatchObject({ kind: "status",
            status: { paymentStatus: "paid", totalAmount: "0.0000", amountPaid: "0.0000", recovery: { action: "none" } } });
    });

    it.each([[], [{ status: "failed", amount: "100000.0000" }], [{ status: "completed", amount: "40000.0000" }]]
        .map(payments => ({ payments })))
    ("offers a new attempt only for a payable balance with no outstanding attempt", async ({ payments }) => {
        expect(await readStatus(payments)).toMatchObject({ status: { recovery: { action: "pay" } } });
    });

    it("recovers the original key on another device without allocating a duplicate payment", async () => {
        expect(await readStatus([pending])).toMatchObject({ status: { paymentStatus: "pending", recovery: {
            action: "resume", requestKey: "original-key", expiresAt: "2026-10-23T00:15:00.000Z",
        } } });
    });

    it.each([
        [{ ...pending, createdAt: new Date("2026-10-22T23:55:00Z") }],
        [{ ...pending, status: "processing" }],
        [pending, { ...pending, merchantReference: "vnpay:9:other-key" }],
        [pending, { status: "completed", amount: "100000.0000" }],
        [{ ...pending, amount: "90000.0000" }],
        [{ ...pending, provider: "other" }],
        [{ ...pending, merchantReference: "vnpay:8:foreign-key" }],
        [{ ...pending, merchantReference: "vnpay:9:invalid/key" }],
        [{ ...pending, createdAt: new Date("invalid") }],
    ].map(payments => ({ payments })))("keeps uncertain or inconsistent payment rows waiting without exposing a key", async ({ payments }) => {
        const result = await readStatus(payments);
        expect(result).toMatchObject({ status: { recovery: { action: "wait" } } });
        if (result.kind === "status") expect(result.status.recovery).not.toHaveProperty("requestKey");
    });

    it.each(["pending", "processing", "completed"])("does not resume or collect again during a %s refund", async status => {
        const result = await readStatus([{ status: "completed", amount: "40000.0000" }, { ...pending, amount: "60000.0000" }],
            [{ status, amount: "10000.0000" }]);
        expect(result).toMatchObject({ status: { recovery: { action: status === "completed" ? "none" : "wait" } } });
    });

    it.each([
        { status: "cancelled" }, { status: "confirmed" }, { fulfillmentStatus: "delivered" }, { channel: "in_store" as const },
    ])("does not offer payment recovery for ineligible order state %s", async overrides => {
        expect(await readStatus([pending], [], overrides)).toMatchObject({ status: { recovery: { action: "none" } } });
    });

    it("does not expose customer recovery keys to a staff reader or another customer", async () => {
        for (const customerId of [null, "999"]) {
            expect(await readStatus([pending], [], {}, { ...context, customerId, employeeId: "3" }))
                .toMatchObject({ status: { recovery: { action: "none" } } });
        }
    });
});
