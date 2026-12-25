import { Router, type Request, type RequestHandler } from "express";
import { createV2HttpAudit, type V2HttpAuditWriter } from "../../../../observability/v2-http-audit.js";
import { dataEndpoint } from "../../../../shared/http/data-endpoint.js";
import type { V2AuthenticatedRequest } from "../../../identity-access/interfaces/http/v2-auth.middleware.js";
import { orderBody, quoteBody } from "../../application/checkout.contract.js";
import type { CheckoutService } from "../../application/checkout.service.js";

const customer = (request: Request) => (request as V2AuthenticatedRequest).v2AccessContext!;

export const createCheckoutRouter = ({ auth, limit, checkout, audit }: {
    auth: RequestHandler;
    /** Both routes answer whether a voucher code exists, so nobody may ask without end. */
    limit: RequestHandler;
    checkout: Pick<CheckoutService, "quote" | "place">; audit?: V2HttpAuditWriter;
}): Router => {
    const router = Router();
    router.post("/checkout/quotes", auth, limit, dataEndpoint("commerce.checkout", (request) =>
        checkout.quote(customer(request), quoteBody.parse(request.body))));
    router.post("/orders", createV2HttpAudit("order.place", audit), auth, limit, dataEndpoint("commerce.checkout", (request) =>
        checkout.place(customer(request), orderBody.parse(request.body))));
    return router;
};
