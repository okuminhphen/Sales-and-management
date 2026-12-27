import { Router, type Response } from "express";
import { reportDependencyFailure } from "../../../../observability/dependency-failure.js";
import { shopSlug, type ManagedShop, type OpenShopFinder, type ShopPageReader } from "../../application/open-shop.js";

/**
 * All that a closed shop still answers: signing in and reading your own orders. A route that is not listed is closed.
 * An order whose answer got lost may be sent again; the checkout itself refuses new ones.
 */
const openWhileClosed: Readonly<Record<string, readonly RegExp[]>> = {
    GET: [/^\/$/, /^\/profile$/, /^\/user\/\d+$/, /^\/order\/(read\/\d+|\d+(\/payment-status)?)$/, /^\/branch\/pickup\/read$/, /^\/notifications\/(my|count)$/],
    POST: [/^\/(login|renew|logout|orders)$/],
};

/**
 * Serves the whole API of one shop under /shops/:slug. Every request finds the shop first,
 * so no route below can sell for a closed shop or fall back to happyshop.
 */
export const createShopRouter = (find: OpenShopFinder, readPage: ShopPageReader, api: Router): Router => {
    const router = Router();
    const unavailable = (response: Response, error: unknown) => {
        reportDependencyFailure("stores.open-shop", error);
        response.status(503).json({ error: { code: "STORE_UNAVAILABLE", message: "Store temporarily unavailable" } });
    };
    router.use("/shops/:slug", async (request, response, next) => {
        let shop: ManagedShop | null;
        try { shop = shopSlug.safeParse(request.params.slug).success ? await find(request.params.slug) : null; }
        catch (error) {
            return unavailable(response, error);
        }
        if (!shop) {
            response.status(404).json({ error: { code: "STORE_NOT_FOUND", message: "Store not found" } });
            return;
        }
        if (!shop.open) {
            if (!openWhileClosed[request.method]?.some((path) => path.test(request.path))) {
                response.status(404).json({ error: { code: "STORE_CLOSED", message: "Store closed" } });
                return;
            }
            request.shopClosed = true;
        }
        request.storeScope = { storeId: shop.storeId };
        response.locals.shop = shop;
        next();
    });
    router.get("/shops/:slug", async (_request, response) => {
        const { storeId, slug, name, open } = response.locals.shop as ManagedShop;
        try { response.status(200).json({ data: { storeId, slug, name, open, page: open ? await readPage(storeId) : null } }); }
        catch (error) { unavailable(response, error); }
    });
    router.use("/shops/:slug", api);
    return router;
};
