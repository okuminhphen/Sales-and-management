import { Router, type Response } from "express";
import { reportDependencyFailure } from "../../../../observability/dependency-failure.js";
import { shopSlug, type OpenShop, type OpenShopFinder, type ShopPageReader } from "../../application/open-shop.js";

/**
 * Serves the whole API of one shop under /shops/:slug. Every request finds the shop first,
 * so no route below can answer for a closed shop or fall back to happyshop.
 */
export const createShopRouter = (find: OpenShopFinder, readPage: ShopPageReader, api: Router): Router => {
    const router = Router();
    const unavailable = (response: Response, error: unknown) => {
        reportDependencyFailure("stores.open-shop", error);
        response.status(503).json({ error: { code: "STORE_UNAVAILABLE", message: "Store temporarily unavailable" } });
    };
    router.use("/shops/:slug", async (request, response, next) => {
        let shop: OpenShop | null;
        try { shop = shopSlug.safeParse(request.params.slug).success ? await find(request.params.slug) : null; }
        catch (error) {
            return unavailable(response, error);
        }
        if (!shop) {
            response.status(404).json({ error: { code: "STORE_NOT_FOUND", message: "Store not found" } });
            return;
        }
        request.storeScope = { storeId: shop.storeId };
        response.locals.shop = shop;
        next();
    });
    router.get("/shops/:slug", async (_request, response) => {
        const { storeId, slug, name } = response.locals.shop as OpenShop;
        try { response.status(200).json({ data: { storeId, slug, name, page: await readPage(storeId) } }); }
        catch (error) { unavailable(response, error); }
    });
    router.use("/shops/:slug", api);
    return router;
};
