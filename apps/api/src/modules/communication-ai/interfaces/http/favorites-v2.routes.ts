import { Router, type RequestHandler } from "express";
import { z } from "zod";
import { validateRequest } from "../../../../middlewares/validateRequest.js";
import { v2EntityId } from "../../../../shared/contracts/v2-entity-id.dto.js";
import { createV2HttpAudit, type V2HttpAuditWriter } from "../../../../observability/v2-http-audit.js";
import type { FavoritesV2Service } from "../../application/favorites-v2.service.js";
import type { V2AuthenticatedRequest } from "../../../identity-access/interfaces/http/v2-auth.middleware.js";

export const createFavoritesV2Router = (dependencies: { auth: RequestHandler; service: FavoritesV2Service; audit?: V2HttpAuditWriter }) => {
    const router = Router();
    router.put("/behavior/like/:productId", createV2HttpAudit("behavior.favorite_set", dependencies.audit), dependencies.auth,
        validateRequest({ params: z.object({ productId: v2EntityId }).strict(), body: z.object({ liked: z.boolean() }).strict() }), async (request, response) => {
            const context = (request as V2AuthenticatedRequest).v2AccessContext;
            if (!context) { response.status(401).json({ EC: 3, EM: "Authentication required", DT: null }); return; }
            const result = await dependencies.service.set(context, request.params.productId, request.body.liked);
            if (result.kind === "updated") { response.json({ EC: 0, EM: "Favorite updated", DT: result.liked }); return; }
            response.status(result.kind === "customer_required" ? 403 : result.kind === "not_found" ? 404 : result.kind === "invalid_input" ? 400 : 503).json({ EC: 1, EM: result.kind, DT: null });
        });
    router.get("/behavior/favorites", dependencies.auth, validateRequest({ query: z.object({ page: z.coerce.number().int().min(1).max(1_000_000).default(1), limit: z.coerce.number().int().min(1).max(100).default(20) }).strict() }), async (request, response) => {
        const context = (request as V2AuthenticatedRequest).v2AccessContext;
        if (!context) { response.status(401).json({ EC: 3, EM: "Authentication required", DT: null }); return; }
        const page = Number(request.query.page); const limit = Number(request.query.limit);
        const result = await dependencies.service.list(context, page, limit);
        if (result.kind !== "listed") { response.status(result.kind === "customer_required" ? 403 : result.kind === "invalid_input" ? 400 : 503).json({ EC: 1, EM: result.kind, DT: null }); return; }
        response.json({ EC: 0, EM: "Favorites", DT: result.items, pagination: { page, limit, totalItems: result.totalItems, totalPages: Math.ceil(result.totalItems / limit) } });
    });
    return router;
};
