import { Router } from "express";
import { validateRequest } from "../../middlewares/validateRequest.js";
import { rateLimit } from "../../middlewares/rateLimit.js";
import { env } from "../../config/env.js";
import type { StoreScopeResolver } from "../stores/application/store-scope.js";
import { createChatbotController } from "./chatbot.controller.js";
import { chatbotMessageBody } from "./chatbot.dto.js";

export const createChatbotRouter = (dependencies: { store: StoreScopeResolver }): Router => {
    const router = Router();
    router.post(
        "/bot/chat",
        rateLimit({
            keyPrefix: "rate-limit:chat",
            maxRequests: env.CHAT_RATE_LIMIT_MAX,
            windowSeconds: env.CHAT_RATE_LIMIT_WINDOW_SECONDS,
            failClosed: env.NODE_ENV === "production",
        }),
        validateRequest({ body: chatbotMessageBody }),
        createChatbotController(dependencies.store),
    );
    return router;
};
