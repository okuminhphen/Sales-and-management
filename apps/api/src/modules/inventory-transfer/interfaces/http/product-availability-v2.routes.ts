import { Router } from "express";
import { z } from "zod";
import { validateRequest } from "../../../../middlewares/validateRequest.js";
import { v2EntityId } from "../../../../shared/contracts/v2-entity-id.dto.js";
import type { ProductAvailabilityV2Service } from "../../application/product-availability-v2.service.js";

export const createProductAvailabilityV2Router = (service: ProductAvailabilityV2Service): Router => {
    const router = Router();
    router.get("/product/:productId/availability", validateRequest({ params: z.object({ productId: v2EntityId }).strict() }), async (request, response) => {
        response.set("Cache-Control", "no-store");
        const result = await service.get(request.params.productId);
        switch (result.kind) {
            case "availability": response.status(200).json({ EM: "Get product availability successfully", EC: 0, DT: result.variants }); return;
            case "invalid_product_id": response.status(400).json({ EM: "Invalid product ID", EC: 1, DT: null }); return;
            case "product_not_found": response.status(404).json({ EM: "Product not found", EC: 1, DT: null }); return;
            case "availability_unavailable": response.status(503).json({ EM: "Availability unavailable", EC: -1, DT: null }); return;
        }
    });
    return router;
};
