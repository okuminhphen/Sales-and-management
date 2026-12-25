import { Router, type RequestHandler } from "express";
import { createV2HttpAudit, type V2HttpAuditWriter } from "../../../../observability/v2-http-audit.js";
import { validateRequest } from "../../../../middlewares/validateRequest.js";
import type { CartMutationV2Service } from "../../application/cart-mutation-v2.service.js";
import type { CartQueryV2Service } from "../../application/cart-query-v2.service.js";
import { dataEndpoint, invalidInput, RequestProblem } from "../../../../shared/http/data-endpoint.js";
import type { V2AuthenticatedRequest } from "../../../identity-access/interfaces/http/v2-auth.middleware.js";
import { createCartV2Controller } from "./cart-v2.controller.js";
import { cartDeleteParamsV2, cartLineBodyV2, cartLineParamsV2, cartReadParamsV2,
    cartReadQueryV2 } from "./cart-v2.dto.js";

/** V2-compatible routes; mounted only by the later V2 composition checkpoint. */
export const createCartV2Router = (dependencies: {
    auth: RequestHandler;
    query: CartQueryV2Service;
    mutation: CartMutationV2Service;
    audit?: V2HttpAuditWriter;
}): Router => {
    const router = Router();
    const controller = createCartV2Controller(dependencies);
    router.get("/cart/read/:userId", dependencies.auth,
        validateRequest({ params: cartReadParamsV2, query: cartReadQueryV2 }), controller.read);
    router.put("/cart/items/:variantId", createV2HttpAudit("cart.set", dependencies.audit), dependencies.auth, dataEndpoint("commerce.cart", async (request) => {
        const { variantId } = cartLineParamsV2.parse(request.params);
        const result = await dependencies.mutation.set((request as V2AuthenticatedRequest).v2AccessContext!, { variantId, ...cartLineBodyV2.parse(request.body) });
        switch (result.kind) {
            case "set": return { quantity: result.quantity };
            case "cart_changed": throw new RequestProblem(409, "CART_CHANGED");
            case "variant_unavailable": throw new RequestProblem(404, "VARIANT_UNAVAILABLE");
            case "customer_profile_required": throw new RequestProblem(403, "CUSTOMER_PROFILE_REQUIRED");
            case "invalid_cart_item": throw invalidInput([]);
            case "cart_unavailable": throw new RequestProblem(503, "SERVICE_UNAVAILABLE");
        }
    }));
    router.delete("/cart/delete/:cartItemId", createV2HttpAudit("cart.remove", dependencies.audit), dependencies.auth,
        validateRequest({ params: cartDeleteParamsV2 }), controller.remove);
    return router;
};
