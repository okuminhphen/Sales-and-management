import { Router } from "express";
import { z } from "zod";
import { validateRequest } from "../../../../middlewares/validateRequest.js";
import { v2EntityId } from "../../../../shared/contracts/v2-entity-id.dto.js";
import { reportDependencyFailure } from "../../../../observability/dependency-failure.js";
import type { StoreScope, StoreScopeResolver } from "../../../stores/application/store-scope.js";
import type { ProductAvailabilityResult, ProductAvailabilityV2Service } from "../../application/product-availability-v2.service.js";

export const createProductAvailabilityV2Router = (service: ProductAvailabilityV2Service, store: StoreScopeResolver): Router => {
    const router = Router();
    router.get("/product/:productId/availability", validateRequest({ params: z.object({ productId: v2EntityId }).strict() }), async (request, response) => {
        response.set("Cache-Control", "no-store");
        let scope: StoreScope | null = null;
        try { scope = await store(request); }
        catch (error) { reportDependencyFailure("inventory-transfer.store-scope", error); }
        const result: ProductAvailabilityResult = scope ? await service.get(scope, request.params.productId)
            : { kind: "availability_unavailable" };
        switch (result.kind) {
            case "availability": response.status(200).json({ EM: "Get product availability successfully", EC: 0, DT: result.variants }); return;
            case "invalid_product_id": response.status(400).json({ EM: "Invalid product ID", EC: 1, DT: null }); return;
            case "product_not_found": response.status(404).json({ EM: "Product not found", EC: 1, DT: null }); return;
            case "availability_unavailable": response.status(503).json({ EM: "Availability unavailable", EC: -1, DT: null }); return;
        }
    });
    return router;
};
