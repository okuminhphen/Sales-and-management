import { Router, type RequestHandler } from "express";
import { validateRequest } from "../../../../middlewares/validateRequest.js";
import { orderReadDetailParamsV2 } from "../../../commerce/interfaces/http/order-read-v2.dto.js";
import type { V2AuthenticatedRequest } from "../../../identity-access/interfaces/http/v2-auth.middleware.js";
import type { StoreScope, StoreScopeResolver } from "../../../stores/application/store-scope.js";
import { reportDependencyFailure } from "../../../../observability/dependency-failure.js";
import type { PaymentStatusV2Service } from "../../application/payment-status-v2.service.js";

export const createPaymentStatusV2Router = (dependencies: { auth: RequestHandler; status: PaymentStatusV2Service;
    store: StoreScopeResolver; takesVnPay: (scope: StoreScope) => Promise<boolean> }): Router => {
    const router = Router();
    router.get("/payment-capabilities", async (request, response) => {
        try {
            response.json({ EC: 0, EM: "OK", DT: { vnPayEnabled: await dependencies.takesVnPay(await dependencies.store(request)) } });
        } catch (error) {
            reportDependencyFailure("payment.capabilities", error);
            response.status(503).json({ EC: -1, EM: "Payment methods unavailable", DT: null });
        }
    });
    router.get("/order/:orderId/payment-status", dependencies.auth,
        validateRequest({ params: orderReadDetailParamsV2 }), async (request, response) => {
            const context = (request as V2AuthenticatedRequest).v2AccessContext;
            if (!context) { response.status(401).json({ EC: 3, EM: "Authentication required", DT: null }); return; }
            const result = await dependencies.status.read(context, request.params.orderId);
            if (result.kind === "status") { response.json({ EC: 0, EM: "OK", DT: result.status }); return; }
            const code = result.kind === "forbidden" ? 403 : result.kind === "order_not_found" ? 404 : result.kind === "invalid_order" ? 400 : 503;
            response.status(code).json({ EC: code === 403 ? 3 : code === 503 ? -1 : 1,
                EM: code === 503 ? "Payment status unavailable" : "Order unavailable", DT: null });
        });
    return router;
};
