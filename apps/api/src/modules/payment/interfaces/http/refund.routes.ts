import { Router, type Request, type RequestHandler } from "express";
import { z } from "zod";
import { createV2HttpAudit, type V2HttpAuditWriter } from "../../../../observability/v2-http-audit.js";
import { dataEndpoint } from "../../../../shared/http/data-endpoint.js";
import { entityId } from "../../../commerce/application/checkout.contract.js";
import type { V2AuthenticatedRequest } from "../../../identity-access/interfaces/http/v2-auth.middleware.js";
import type { RefundService } from "../../application/refund.service.js";

const id = z.object({ id: entityId });
const open = z.object({ reason: z.string().trim().min(1).max(500) }).strict();
const complete = z.object({ reference: z.string().trim().min(1).max(100) }).strict();
const nothing = z.object({}).strict().default({});

/** What was paid for an order, and the way back of that money. Every command is safe to send again. */
export const createRefundRouter = ({ auth, refunds, audit }: {
    auth: RequestHandler; refunds: Pick<RefundService, "paymentsOf" | "open" | "complete" | "cancel">; audit?: V2HttpAuditWriter;
}): Router => {
    const router = Router();
    const context = (request: Request) => (request as V2AuthenticatedRequest).v2AccessContext!;
    const idOf = (request: Request) => id.parse(request.params).id;
    const answer = (action: (request: Request) => Promise<unknown>) => dataEndpoint("payment.refunds", action);

    router.get("/orders/:id/payments", auth, answer((request) => refunds.paymentsOf(context(request), idOf(request))));
    router.post("/payments/:id/refunds", createV2HttpAudit("refund.open", audit), auth,
        answer((request) => refunds.open(context(request), idOf(request), open.parse(request.body).reason)));
    router.post("/refunds/:id/complete", createV2HttpAudit("refund.complete", audit), auth,
        answer((request) => refunds.complete(context(request), idOf(request), complete.parse(request.body).reference)));
    router.post("/refunds/:id/cancel", createV2HttpAudit("refund.cancel", audit), auth,
        answer((request) => { nothing.parse(request.body); return refunds.cancel(context(request), idOf(request)); }));
    return router;
};
