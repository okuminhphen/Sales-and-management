import { Router } from "express";
import { validateRequest } from "../../../../middlewares/validateRequest.js";
import { reportDependencyFailure } from "../../../../observability/dependency-failure.js";
import type { StoreScope, StoreScopeResolver } from "../../../stores/application/store-scope.js";
import type { CatalogCategoryQueryV2Service } from "../../application/catalog-category-query-v2.service.js";
import { catalogListQueryV2 } from "./catalog-read-v2.dto.js";

/** Public category tree. Products are read through store-product.routes.ts. */
export const createCatalogReadV2Router = (services: {
    store: StoreScopeResolver; categories: CatalogCategoryQueryV2Service;
}): Router => {
    const router = Router();
    router.get("/category/read", validateRequest({ query: catalogListQueryV2 }), async (request, response) => {
        const unavailable = () => { response.status(503).json({ EM: "Catalog unavailable", EC: -1, DT: null }); };
        let scope: StoreScope;
        try { scope = await services.store(request); }
        catch (error) { reportDependencyFailure("catalog.store-scope", error); unavailable(); return; }
        const result = await services.categories.list(scope, request.query);
        if (result.kind === "catalog_unavailable") { unavailable(); return; }
        if (result.kind === "invalid_catalog_query") { response.status(400).json({ EM: "Invalid catalog query", EC: 1, DT: null }); return; }
        const { categories, ...pagination } = result.page;
        response.status(200).json({ EM: "Get categories successfully", EC: 0, DT: categories, pagination });
    });
    return router;
};
