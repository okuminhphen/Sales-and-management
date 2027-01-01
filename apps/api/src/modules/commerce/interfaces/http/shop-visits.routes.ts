import { Router, type RequestHandler } from "express";
import { rateLimit } from "../../../../middlewares/rateLimit.js";
import { dataEndpoint, RequestProblem } from "../../../../shared/http/data-endpoint.js";
import { visibleBranches } from "../../../identity-access/application/visible-branches.js";
import type { V2AuthenticatedRequest } from "../../../identity-access/interfaces/http/v2-auth.middleware.js";
import type { StoreScopeResolver } from "../../../stores/application/store-scope.js";
import { salesQuery } from "../../application/sales-report.service.js";
import { visitBody } from "../../application/shop-visits.js";
import type { ShopVisitsRepository } from "../../persistence/shop-visits.repository.js";

// Visits have no branch. The reader's grants determine which orders are visible.
const visitQuery = salesQuery.refine(query => query.branchId === undefined, { path: ["branchId"], message: "unsupported_filter" });

export const visitCollector = (visits: ShopVisitsRepository, store: StoreScopeResolver) => {
    const router = Router();
    // Shared shop quota. Never use the middleware's IP default or any client-supplied identifier.
    const limit = rateLimit({ keyPrefix: "rate-limit:shop-visits", maxRequests: 600, windowSeconds: 60,
        keyGenerator: async request => (await store(request)).storeId });
    router.post("/visits", limit, dataEndpoint("commerce.count-visit", async request => {
        if (!request.is("application/json") || request.originalUrl.includes("?")) throw new RequestProblem(400, "INVALID_INPUT");
        const { step } = visitBody.parse(request.body);
        if (!await visits.count(await store(request), step)) throw new RequestProblem(404, "STORE_CLOSED");
        return null;
    }, 204));
    return router;
};

export const visitReport = (visits: ShopVisitsRepository, auth: RequestHandler) => {
    const router = Router();
    router.get("/reports/visits", auth, dataEndpoint("commerce.visit-report", request => {
        const context = (request as V2AuthenticatedRequest).v2AccessContext!;
        return visits.read(context, visibleBranches(context, "report.read"), visitQuery.parse(request.query));
    }));
    return router;
};
