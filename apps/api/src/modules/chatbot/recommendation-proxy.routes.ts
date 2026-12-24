import axios from "axios";
import { Router } from "express";
import { z } from "zod";
import { env } from "../../config/env.js";
import { validateRequest } from "../../middlewares/validateRequest.js";
import { rateLimit } from "../../middlewares/rateLimit.js";
import type { V2AuthenticatedRequest } from "../identity-access/interfaces/http/v2-auth.middleware.js";
import type { StoreScope, StoreScopeResolver } from "../stores/application/store-scope.js";
import { reportDependencyFailure } from "../../observability/dependency-failure.js";
import type { RequestHandler } from "express";
import {
    aiPersonalizedRecommendationResponse,
    aiRecommendationResponse,
} from "./chatbot.dto.js";

const productParams = z.object({ productId: z.string().regex(/^[1-9]\d{0,18}$/) }).strict();
const recommendationQuery = z.object({ num: z.coerce.number().int().min(1).max(50).default(10) }).strict();

const unavailable = { EM: "AI service unavailable", EC: 2, DT: null };
const recommendationRateLimit = () => rateLimit({
    keyPrefix: "rate-limit:recommendation",
    maxRequests: env.CHAT_RATE_LIMIT_MAX,
    windowSeconds: env.CHAT_RATE_LIMIT_WINDOW_SECONDS,
    failClosed: env.NODE_ENV === "production",
});

/** Browser-facing recommendation proxy. The browser never receives the private AI service URL. */
export const createRecommendationProxyRouter = (dependencies: {
    auth: RequestHandler;
    /** The shop of the public route. The personalized route uses the shop of the session. */
    store: StoreScopeResolver;
}): Router => {
    const router = Router();
    router.get("/product/recommend/:productId", recommendationRateLimit(),
        validateRequest({ params: productParams }), async (request, response) => {
        let scope: StoreScope;
        try { scope = await dependencies.store(request); }
        catch (error) {
            reportDependencyFailure("recommendation.store-scope", error);
            response.status(503).json(unavailable);
            return;
        }
        try {
            const upstream = await axios.get(`${env.AI_SERVICE_URL}/recommend/${request.params.productId}`, {
                params: { storeId: scope.storeId },
                timeout: env.AI_SERVICE_TIMEOUT_MS,
            });
            const products = aiRecommendationResponse.parse(upstream.data);
            response.status(200).json({ EM: "Get recommended products successfully", EC: 0, DT: products });
        } catch {
            response.status(502).json(unavailable);
        }
    });
    router.get("/recommend-product", recommendationRateLimit(), dependencies.auth,
        validateRequest({ query: recommendationQuery }),
        async (request, response) => {
            const context = (request as V2AuthenticatedRequest).v2AccessContext!;
            try {
                const upstream = await axios.get(`${env.AI_SERVICE_URL}/recommend-product-for-user`, {
                    params: { storeId: context.storeId, userId: context.accountId, num: request.query.num },
                    timeout: env.AI_SERVICE_TIMEOUT_MS,
                });
                const payload = aiPersonalizedRecommendationResponse.parse(upstream.data);
                response.status(200).json({ EM: "Get personalized recommendations successfully", EC: 0,
                    DT: payload.recommendations });
            } catch {
                response.status(502).json(unavailable);
            }
        });
    return router;
};
