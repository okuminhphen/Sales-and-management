import express, { type RequestHandler } from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

import type { V2AccessContext } from "../../src/modules/identity-access/application/access-context.js";
import type { V2AuthenticatedRequest } from "../../src/modules/identity-access/interfaces/http/v2-auth.middleware.js";
import { PaymentStatusV2Service } from "../../src/modules/payment/application/payment-status-v2.service.js";
import { createPaymentStatusV2Router } from "../../src/modules/payment/interfaces/http/payment-status-v2.routes.js";
import { serializeEntityId, serializeMoney } from "../../src/shared/contracts/database-scalars.js";

const context: V2AccessContext = {
    accountId: "7", storeId: "1", customerId: "3", employeeId: null,
    grants: [{ roleCode: "CUSTOMER", scope: { type: "global" }, permissions: [] }],
};
const orderId = "9007199254740993";
type ReadResult = Awaited<ReturnType<PaymentStatusV2Service["read"]>>;
const paymentState = (paymentStatus: "paid" | "pending"): ReadResult => ({
    kind: "status",
    status: {
        orderId: serializeEntityId(orderId), paymentStatus,
        totalAmount: serializeMoney("900719925474.0000"),
        amountPaid: serializeMoney(paymentStatus === "paid" ? "900719925474.0000" : "0.0000"),
        recovery: { action: paymentStatus === "paid" ? "none" : "wait" },
    },
});

const setup = (result: ReadResult = paymentState("paid"), vnPayEnabled = false) => {
    const service = new PaymentStatusV2Service({
        orders: { detail: async () => ({ kind: "forbidden" as const }) },
        repository: { read: async () => ({ payments: [], refunds: [] }) },
    });
    const read = vi.spyOn(service, "read").mockResolvedValue(result);
    const auth: RequestHandler = (incoming, response, next) => {
        if (incoming.header("authorization") !== "Bearer test-customer") {
            response.status(401).json({ EC: 3, EM: "Authentication required", DT: null });
            return;
        }
        (incoming as V2AuthenticatedRequest).v2AccessContext = context;
        next();
    };
    const app = express();
    app.use(express.json());
    app.use("/api/v1", createPaymentStatusV2Router({ auth, status: service,
        store: async () => ({ storeId: "1" }), takesVnPay: async () => vnPayEnabled }));
    return { app, read };
};

describe("payment status V2 HTTP boundary", () => {
    it("publishes only payment availability and no provider configuration without requiring login", async () => {
        const { app, read } = setup();
        const response = await request(app).get("/api/v1/payment-capabilities").expect(200);
        expect(response.body).toEqual({ EC: 0, EM: "OK", DT: { vnPayEnabled: false } });
        expect(read).not.toHaveBeenCalled();
    });

    it("reports VNPay enabled while cash-at-pickup remains unavailable", async () => {
        const { app } = setup(paymentState("paid"), true);
        const response = await request(app).get("/api/v1/payment-capabilities").expect(200);
        expect(response.body.DT).toEqual({ vnPayEnabled: true });
    });

    it("requires authentication before calling the payment use case", async () => {
        const { app, read } = setup();
        await request(app).get(`/api/v1/order/${orderId}/payment-status`).expect(401);
        expect(read).not.toHaveBeenCalled();
    });

    it.each(["0", "not-an-order", "9223372036854775808"])("rejects malformed order identifier %s before reading payment state", async (id) => {
        const { app, read } = setup();
        const response = await request(app).get(`/api/v1/order/${id}/payment-status`)
            .set("Authorization", "Bearer test-customer").expect(400);
        expect(response.body).toMatchObject({ EC: 1, DT: null });
        expect(read).not.toHaveBeenCalled();
    });

    it("returns the authoritative state with exact bigint ID and decimal strings", async () => {
        const { app, read } = setup();
        const response = await request(app).get(`/api/v1/order/${orderId}/payment-status`)
            .set("Authorization", "Bearer test-customer").expect(200);
        expect(response.body).toEqual({ EC: 0, EM: "OK", DT: {
            orderId, paymentStatus: "paid", amountPaid: "900719925474.0000", totalAmount: "900719925474.0000",
            recovery: { action: "none" },
        } });
        expect(read).toHaveBeenCalledWith(context, orderId);
    });

    it.each([
        ["forbidden", 403, 3], ["order_not_found", 404, 1],
        ["invalid_order", 400, 1], ["order_unavailable", 503, -1],
    ] as const)("maps %s to a safe %s envelope without exposing order data", async (kind, status, errorCode) => {
        const { app } = setup({ kind });
        const response = await request(app).get(`/api/v1/order/${orderId}/payment-status`)
            .set("Authorization", "Bearer test-customer").expect(status);
        expect(response.body).toEqual({ EC: errorCode, EM: status === 503 ? "Payment status unavailable" : "Order unavailable", DT: null });
    });

    it("cannot turn pending into paid through forged browser return query parameters", async () => {
        const { app, read } = setup(paymentState("pending"));
        const response = await request(app).get(`/api/v1/order/${orderId}/payment-status`)
            .query({ status: "SUCCESS", responseCode: "00", amount: "1", accountId: "999", customerId: "999" })
            .set("Authorization", "Bearer test-customer").expect(200);
        expect(response.body).toEqual({ EC: 0, EM: "OK", DT: {
            orderId, paymentStatus: "pending", amountPaid: "0.0000", totalAmount: "900719925474.0000",
            recovery: { action: "wait" },
        } });
        expect(read).toHaveBeenCalledWith(context, orderId);
    });
});
