import express, { type RequestHandler } from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

import { VnPayPaymentCallbackV2Service } from "../../src/modules/payment/application/vnpay-payment-callback-v2.service.js";
import { VnPayPaymentRequestV2Service } from "../../src/modules/payment/application/vnpay-payment-request-v2.service.js";
import { VnPayPaymentReturnV2Service } from "../../src/modules/payment/application/vnpay-payment-return-v2.service.js";
import { createVnPayPaymentV2Router } from "../../src/modules/payment/interfaces/http/vnpay-payment-v2.routes.js";
import { oneMerchant } from "../support/oneMerchant.js";
import { serializeEntityId, type EntityId } from "../../src/shared/contracts/database-scalars.js";

const paymentId = serializeEntityId("42");

const payload = { vnp_TxnRef: "V242", vnp_SecureHash: "signature" };
const destination = "http://localhost:3000/payment-status";

const setup = (options: {
    enabled?: boolean;
    invalid?: boolean;
    resolvedOrderId?: string | null;
    resolverFailure?: boolean;
    page?: string;
} = {}) => {
    const gateways = oneMerchant({ verifyCallback: () => ({ kind: "invalid", reason: "invalid_signature" }) });
    const returns = new VnPayPaymentReturnV2Service({ gateways });
    const returnHandle = vi.spyOn(returns, "handle").mockResolvedValue(
        options.invalid ? { kind: "invalid_callback" } : { kind: "awaiting_confirmation", paymentId });
    const callbacks = new VnPayPaymentCallbackV2Service({
        gateways, repository: { apply: async () => ({ kind: "callback_unavailable" as const }) },
    });
    const callbackHandle = vi.spyOn(callbacks, "handle");
    const requests = new VnPayPaymentRequestV2Service({
        attempts: { reserve: async () => ({ kind: "forbidden" as const }) },
        gateways,
    });
    const orderForReturn = vi.fn(async (_paymentId: EntityId) => {
        if (options.resolverFailure) throw new Error("Database connection secret must not leak");
        return options.resolvedOrderId === null ? null
            : { orderId: options.resolvedOrderId ?? "9", page: options.page ?? "/payment-status" };
    });
    const auth: RequestHandler = (_incoming, response) => { response.sendStatus(401); };
    const dependencies = {
        auth, requests, returns, callbacks,
        ...(options.enabled === false ? {} : { browserRedirect: { url: "http://localhost:3000", orderForReturn } }),
    };
    const app = express();
    app.use("/api/v1", createVnPayPaymentV2Router(dependencies));
    return { app, orderForReturn, returnHandle, callbackHandle };
};

describe("VNPay browser return redirect", () => {
    it("redirects a verified browser return to frontend with only the resolved order ID", async () => {
        const { app, orderForReturn, callbackHandle } = setup();
        const response = await request(app).get("/api/v1/payment-return").query(payload).expect(303);
        expect(response.headers.location).toBe(`${destination}?orderId=9`);
        expect(orderForReturn).toHaveBeenCalledWith(paymentId);
        expect(callbackHandle).not.toHaveBeenCalled();
    });

    it("redirects to the page of the shop that sold the order", async () => {
        const { app } = setup({ page: "/s/may-wear/payment-status" });
        const response = await request(app).get("/api/v1/payment-return").query(payload).expect(303);
        expect(response.headers.location).toBe("http://localhost:3000/s/may-wear/payment-status?orderId=9");
    });

    it("rejects an invalid callback without resolving its order or redirecting", async () => {
        const { app, orderForReturn, callbackHandle } = setup({ invalid: true });
        const response = await request(app).get("/api/v1/payment-return").query(payload).expect(400);
        expect(response.headers.location).toBeUndefined();
        expect(response.body).toEqual({ error: { code: "INVALID_PAYMENT_RETURN", message: "Payment return could not be verified." } });
        expect(orderForReturn).not.toHaveBeenCalled();
        expect(callbackHandle).not.toHaveBeenCalled();
    });

    it("redirects without order ID when no matching order exists and never treats the payment ID as an order", async () => {
        const { app, orderForReturn, callbackHandle } = setup({ resolvedOrderId: null });
        const response = await request(app).get("/api/v1/payment-return").query(payload).expect(303);
        expect(response.headers.location).toBe(destination);
        expect(orderForReturn).toHaveBeenCalledWith(paymentId);
        expect(callbackHandle).not.toHaveBeenCalled();
    });

    it("returns a safe service error without redirecting when order lookup is unavailable", async () => {
        const { app, callbackHandle } = setup({ resolverFailure: true });
        const response = await request(app).get("/api/v1/payment-return").query(payload).expect(503);
        expect(response.headers.location).toBeUndefined();
        expect(response.body).toEqual({ error: {
            code: "PAYMENT_RETURN_UNAVAILABLE", message: "Payment return is temporarily unavailable.",
        } });
        expect(callbackHandle).not.toHaveBeenCalled();
    });

    it("preserves the legacy JSON response when browser redirect is not configured", async () => {
        const { app, orderForReturn, callbackHandle } = setup({ enabled: false });
        const response = await request(app).get("/api/v1/payment-return").query(payload).expect(200);
        expect(response.body).toEqual({ status: "awaiting_confirmation" });
        expect(response.headers.location).toBeUndefined();
        expect(orderForReturn).not.toHaveBeenCalled();
        expect(callbackHandle).not.toHaveBeenCalled();
    });
});
