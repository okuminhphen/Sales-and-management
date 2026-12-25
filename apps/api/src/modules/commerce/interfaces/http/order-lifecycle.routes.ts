import { Router, type Request, type RequestHandler } from "express";
import { z } from "zod";
import { createV2HttpAudit, type V2HttpAuditWriter } from "../../../../observability/v2-http-audit.js";
import { dataEndpoint } from "../../../../shared/http/data-endpoint.js";
import type { V2AuthenticatedRequest } from "../../../identity-access/interfaces/http/v2-auth.middleware.js";
import { entityId } from "../../application/checkout.contract.js";
import type { LifecycleCommand, OrderLifecycleService } from "../../application/order-lifecycle.service.js";

const params = z.object({ orderId: entityId });
const nothing = z.object({}).strict().default({});
const why = z.object({ reason: z.string().trim().min(1).max(500) }).strict();
const bodies: Record<LifecycleCommand["action"], z.ZodType<object>> = {
    confirm: nothing,
    ready: nothing,
    handover: z.object({ cashReceived: z.string().regex(/^\d{1,15}(\.\d{1,4})?$/).nullable() }).strict(),
    exception: why,
    cancel: why,
};

/** The steps of a pickup order, for the people of the shop. Safe to send again. */
export const createOrderLifecycleRouter = ({ auth, orders, audit }: {
    auth: RequestHandler; orders: Pick<OrderLifecycleService, "run">; audit?: V2HttpAuditWriter;
}): Router => {
    const router = Router();
    for (const action of Object.keys(bodies) as LifecycleCommand["action"][]) {
        router.post(`/orders/:orderId/${action}`, createV2HttpAudit(`order.${action}`, audit), auth, dataEndpoint("commerce.order-lifecycle", (request: Request) =>
            orders.run((request as V2AuthenticatedRequest).v2AccessContext!, params.parse(request.params).orderId,
                { action, ...bodies[action].parse(request.body) } as LifecycleCommand)));
    }
    return router;
};
