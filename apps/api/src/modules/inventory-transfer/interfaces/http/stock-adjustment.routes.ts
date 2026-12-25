import { Router, type RequestHandler } from "express";
import { z } from "zod";
import { createV2HttpAudit, type V2HttpAuditWriter } from "../../../../observability/v2-http-audit.js";
import { plainText } from "../../../../shared/contracts/plain-text.js";
import { dataEndpoint, RequestProblem } from "../../../../shared/http/data-endpoint.js";
import type { V2AuthenticatedRequest } from "../../../identity-access/interfaces/http/v2-auth.middleware.js";
import { commandKey, entityId } from "../../../stores/application/studio.contract.js";
import type { InventoryAdjustmentV2Service } from "../../application/inventory-adjustment-v2.service.js";

const adjustment = z.strictObject({
    branchId: entityId, variantId: entityId, quantityDelta: z.int().min(-1_000_000).max(1_000_000).refine((value) => value !== 0),
    reason: plainText(1, 100), idempotencyKey: commandKey,
});

/** Corrects the counted stock of one SKU at one branch. The same key never counts twice. */
export const createStockAdjustmentRouter = (dependencies: {
    auth: RequestHandler; adjustments: InventoryAdjustmentV2Service; audit?: V2HttpAuditWriter;
}): Router => {
    const router = Router();
    router.post("/stock-adjustments", createV2HttpAudit("inventory.adjust", dependencies.audit), dependencies.auth,
        dataEndpoint("inventory-transfer.stock-adjustment", async (request) => {
            const context = (request as V2AuthenticatedRequest).v2AccessContext;
            if (!context) throw new RequestProblem(401, "UNAUTHENTICATED");
            const input = adjustment.parse({ ...z.record(z.string(), z.unknown()).parse(request.body), idempotencyKey: request.header("Idempotency-Key") });
            const result = await dependencies.adjustments.adjust(context, input);
            switch (result.kind) {
                case "adjusted":
                case "replayed": return { movementId: result.movementId, balanceAfter: result.balanceAfter, replayed: result.kind === "replayed" };
                case "forbidden": throw new RequestProblem(403, "FORBIDDEN");
                case "stock_target_not_found": throw new RequestProblem(404, "STOCK_TARGET_NOT_FOUND");
                case "insufficient_stock": throw new RequestProblem(409, "INSUFFICIENT_STOCK");
                case "idempotency_conflict": throw new RequestProblem(409, "IDEMPOTENCY_CONFLICT");
                case "invalid_adjustment_input": throw new RequestProblem(400, "INVALID_INPUT");
                case "inventory_unavailable": throw new Error("Stock adjustment failed.");
            }
        }));
    return router;
};
