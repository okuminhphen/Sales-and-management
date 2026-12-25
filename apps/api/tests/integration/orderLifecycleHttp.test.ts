import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import type { OrderLifecycleService } from "../../src/modules/commerce/application/order-lifecycle.service.js";
import { createOrderLifecycleRouter } from "../../src/modules/commerce/interfaces/http/order-lifecycle.routes.js";
import type { V2AccessContext } from "../../src/modules/identity-access/application/access-context.js";
import { createV2AuthMiddleware } from "../../src/modules/identity-access/interfaces/http/v2-auth.middleware.js";
import { serializeEntityId } from "../../src/shared/contracts/database-scalars.js";
import { RequestProblem } from "../../src/shared/http/data-endpoint.js";

const context: V2AccessContext = {
    accountId: "7", storeId: "1", customerId: null, employeeId: "9",
    grants: [{ roleCode: "SALES_STAFF", scope: { type: "branch", branchId: "3" }, permissions: ["order.manage.branch"] }],
};
const progress = { id: serializeEntityId("12"), status: "confirmed", fulfillmentStatus: "preparing", pickupDueAt: null };

const setup = () => {
    const run = vi.fn<OrderLifecycleService["run"]>().mockResolvedValue(progress);
    const audit = vi.fn();
    const app = express();
    app.use(express.json());
    app.use(createOrderLifecycleRouter({ orders: { run }, audit, auth: createV2AuthMiddleware({
        accessContexts: { findActiveByAccountId: async () => context },
        verifyToken: () => ({ version: 2, accountId: serializeEntityId("7"), customerId: null, employeeId: serializeEntityId("9"), roleGrants: [] }),
    }) }));
    const send = (path: string, body: object = {}) => request(app).post(`/orders/${path}`).set("Authorization", "Bearer token").send(body);
    return { app, audit, run, send };
};

describe("the steps of an order over HTTP", () => {
    it("needs a session and refuses what it does not understand", async () => {
        const { app, run, send } = setup();
        await request(app).post("/orders/12/confirm").expect(401);
        for (const [path, body] of [["zero/confirm", {}], ["0/ready", {}], ["12/confirm", { reason: "x" }], ["12/ready", { force: true }],
            ["12/handover", {}], ["12/handover", { cashReceived: 150000 }], ["12/handover", { cashReceived: "-1" }], ["12/handover", { cashReceived: "1.00001" }],
            ["12/handover", { cashReceived: "1", paid: true }], ["12/cancel", {}], ["12/cancel", { reason: " " }], ["12/cancel", { reason: "x".repeat(501) }]] as const) {
            const { status, body: answer } = await send(path, body);
            expect([path, status, answer.error?.code]).toEqual([path, 400, "INVALID_INPUT"]);
        }
        expect(run).not.toHaveBeenCalled();
    });

    it("passes on each step and records who took it", async () => {
        const { audit, run, send } = setup();
        for (const [path, body, command] of [["confirm", {}, { action: "confirm" }], ["ready", {}, { action: "ready" }],
            ["handover", { cashReceived: "150000.0000" }, { action: "handover", cashReceived: "150000.0000" }],
            ["handover", { cashReceived: null }, { action: "handover", cashReceived: null }],
            ["cancel", { reason: " Khách đổi ý " }, { action: "cancel", reason: "Khách đổi ý" }]] as const) {
            expect((await send(`12/${path}`, body).expect(200)).body).toEqual({ data: progress });
            expect(run).toHaveBeenLastCalledWith(context, "12", command);
            expect(audit).toHaveBeenLastCalledWith(expect.objectContaining({ action: `order.${path}`, accountId: "7", resourceId: "12", statusCode: 200, outcome: "succeeded" }));
        }
    });

    it("tells why a step was refused, and nothing about what broke", async () => {
        const { audit, run, send } = setup();
        run.mockRejectedValueOnce(new RequestProblem(409, "HOLD_EXPIRED"));
        expect((await send("12/confirm").expect(409)).body.error.code).toBe("HOLD_EXPIRED");
        expect(audit).toHaveBeenLastCalledWith(expect.objectContaining({ action: "order.confirm", statusCode: 409 }));
        run.mockRejectedValueOnce(new Error("private SQL"));
        const { body } = await send("12/ready").expect(503);
        expect(body.error.code).toBe("SERVICE_UNAVAILABLE");
        expect(JSON.stringify(body)).not.toContain("private SQL");
    });
});
