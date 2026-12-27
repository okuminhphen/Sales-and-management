import { Router, type RequestHandler } from "express";
import { reportDependencyFailure } from "../../../../observability/dependency-failure.js";
import { isBackofficeContext } from "../../../identity-access/application/access-context.js";
import { unauthenticated, type V2AuthenticatedRequest } from "../../../identity-access/interfaces/http/v2-auth.middleware.js";
import type { ManagedShopFinder } from "../../application/open-shop.js";
import { entityId } from "../../application/studio.contract.js";

/**
 * Serves the whole API of one shop, open or still a draft, to the people who run it, under /stores/:storeId.
 * Many routes below are public for the storefront, so this gate comes before all of them, including those added later.
 * A shop that does not exist answers like a shop of someone else.
 */
export const createStoreAdminRouter = (dependencies: { auth: RequestHandler; logoutAuth?: RequestHandler; find: ManagedShopFinder; api: Router }): Router => {
    const { auth, logoutAuth = auth, find, api } = dependencies;
    const router = Router();
    router.use("/stores/:storeId", (request, response, next) => {
        const storeId = entityId.safeParse(request.params.storeId);
        if (!storeId.success) {
            response.status(404).json({ error: { code: "STORE_NOT_FOUND", message: "Store not found" } });
            return;
        }
        request.storeScope = { storeId: storeId.data };
        response.setHeader("Cache-Control", "private, no-store");
        // These POST handlers check credentials themselves, including a recently expired bearer.
        if (request.method === "POST" && ["/admin/login", "/admin/renew", "/renew"].includes(request.path)) return next();
        const authorize = request.method === "POST" && request.path === "/logout" ? logoutAuth : auth;
        return authorize(request, response, (error?: unknown) => {
            if (error) return next(error);
            const context = (request as V2AuthenticatedRequest).v2AccessContext;
            return context && isBackofficeContext(context) ? next() : unauthenticated(response);
        });
    });
    router.get("/stores/:storeId", async (request, response) => {
        try {
            const shop = await find(request.params.storeId);
            if (shop) response.status(200).json({ data: shop });
            else unauthenticated(response);
        } catch (error) {
            reportDependencyFailure("stores.managed-shop", error);
            response.status(503).json({ error: { code: "STORE_UNAVAILABLE", message: "Store temporarily unavailable" } });
        }
    });
    router.use("/stores/:storeId", api);
    return router;
};
