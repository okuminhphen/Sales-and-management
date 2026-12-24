import { Router } from "express";
import { reportDependencyFailure } from "../../../../observability/dependency-failure.js";
import { shopSlug, type OpenShop, type OpenShopFinder } from "../../application/open-shop.js";

/**
 * Serves the whole API of one shop under /shops/:slug. Every request finds the shop first,
 * so no route below can answer for a closed shop or fall back to happyshop.
 */
export const createShopRouter = (find: OpenShopFinder, api: Router): Router => {
    const router = Router();
    router.use("/shops/:slug", async (request, response, next) => {
        let shop: OpenShop | null;
        try { shop = shopSlug.safeParse(request.params.slug).success ? await find(request.params.slug) : null; }
        catch (error) {
            reportDependencyFailure("stores.open-shop", error);
            response.status(503).json({ error: { code: "STORE_UNAVAILABLE", message: "Store temporarily unavailable" } });
            return;
        }
        if (!shop) {
            response.status(404).json({ error: { code: "STORE_NOT_FOUND", message: "Store not found" } });
            return;
        }
        request.storeScope = { storeId: shop.storeId };
        response.locals.shop = shop;
        next();
    });
    router.get("/shops/:slug", (_request, response) => {
        const { storeId, slug, name } = response.locals.shop as OpenShop;
        response.status(200).json({ data: { storeId, slug, name } });
    });
    router.use("/shops/:slug", api);
    return router;
};
