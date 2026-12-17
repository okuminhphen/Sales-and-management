import { Router, type RequestHandler } from "express";
import { z } from "zod";
import { validateRequest } from "../../../../middlewares/validateRequest.js";
import { v2EntityId } from "../../../../shared/contracts/v2-entity-id.dto.js";
import { createV2HttpAudit, type V2HttpAuditWriter } from "../../../../observability/v2-http-audit.js";
import type { OwnReviewV2Service } from "../../application/own-review-v2.service.js";
import type { V2AuthenticatedRequest } from "../../../identity-access/interfaces/http/v2-auth.middleware.js";

export const createOwnReviewV2Router = (dependencies: { auth: RequestHandler; service: OwnReviewV2Service; audit?: V2HttpAuditWriter }) => {
    const router = Router();
    const handler = (operation: "read" | "update" | "delete"): RequestHandler => async (request, response) => {
        const context = (request as V2AuthenticatedRequest).v2AccessContext;
        if (!context) { response.status(401).json({ EC: 3, EM: "Authentication required", DT: null }); return; }
        const result = await dependencies.service.execute(context, operation, request.params.id, request.body);
        if (result.kind === "read") { response.json({ EC: 0, EM: "Own review", DT: result.review }); return; }
        if (result.kind === "changed") { response.locals.auditResourceId = request.params.id; response.json({ EC: 0, EM: "Review updated", DT: null }); return; }
        response.status(result.kind === "customer_required" ? 403 : result.kind === "not_found" ? 404 : result.kind === "invalid_input" ? 400 : 503).json({ EC: 1, EM: result.kind, DT: null });
    };
    const params = z.object({ id: v2EntityId }).strict();
    router.get("/review/own/product/:id", dependencies.auth, validateRequest({ params }), handler("read"));
    router.put("/review/own/:id", createV2HttpAudit("review.update_own", dependencies.audit), dependencies.auth, validateRequest({ params, body: z.object({ rating: z.number().int().min(1).max(5), comment: z.string().trim().min(1).max(2000) }).strict() }), handler("update"));
    router.delete("/review/own/:id", createV2HttpAudit("review.delete_own", dependencies.audit), dependencies.auth, validateRequest({ params }), handler("delete"));
    return router;
};
