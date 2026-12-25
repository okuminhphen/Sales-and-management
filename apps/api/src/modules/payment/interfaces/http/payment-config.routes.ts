import { Router, type Request, type RequestHandler } from "express";
import { z } from "zod";
import { createV2HttpAudit, type V2HttpAuditWriter } from "../../../../observability/v2-http-audit.js";
import { dataEndpoint } from "../../../../shared/http/data-endpoint.js";
import type { V2AuthenticatedRequest } from "../../../identity-access/interfaces/http/v2-auth.middleware.js";
import type { PaymentConfigService } from "../../application/payment-config.service.js";

const merchant = z.object({ tmnCode: z.string().regex(/^[A-Za-z0-9]{8}$/), hashSecret: z.string().regex(/^[\x21-\x7e]{16,128}$/) }).strict();
const contextOf = (request: Request) => (request as V2AuthenticatedRequest).v2AccessContext!;

/** Where the money of a shop goes. Only for the people who own it. */
export const createPaymentConfigRouter = ({ auth, limit, configs, audit }: {
    auth: RequestHandler; limit: RequestHandler; configs: Pick<PaymentConfigService, "read" | "replace" | "stop">; audit?: V2HttpAuditWriter;
}): Router => {
    const router = Router();
    const path = "/payment-config/vnpay";
    const endpoint = (action: (request: Request) => Promise<unknown>) => dataEndpoint("payment.config", action);
    router.get(path, auth, endpoint((request) => configs.read(contextOf(request))));
    router.put(path, createV2HttpAudit("payment.config.replace", audit), auth, limit,
        endpoint((request) => configs.replace(contextOf(request), merchant.parse(request.body))));
    router.delete(path, createV2HttpAudit("payment.config.stop", audit), auth, endpoint((request) => configs.stop(contextOf(request))));
    return router;
};
