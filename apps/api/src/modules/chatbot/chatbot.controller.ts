import axios from "axios";
import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { reportDependencyFailure } from "../../observability/dependency-failure.js";
import type { StoreScope, StoreScopeResolver } from "../stores/application/store-scope.js";
import type { ChatbotMessageDto } from "./chatbot.dto.js";
import { sendChatMessage } from "./chatbot.service.js";

const unavailable = { EM: "AI service unavailable", EC: 2, DT: null };

export const createChatbotController = (store: StoreScopeResolver) => async (
    req: Request<Record<string, never>, unknown, ChatbotMessageDto>,
    res: Response,
    next: NextFunction,
): Promise<void> => {
    let scope: StoreScope;
    try { scope = await store(req); }
    catch (error) {
        reportDependencyFailure("chatbot.store-scope", error);
        res.status(503).json(unavailable);
        return;
    }
    try {
        const { message, history } = req.body;
        const requestId = res.getHeader("X-Request-ID");
        res.status(200).json(
            await sendChatMessage(scope, message, history, typeof requestId === "string" ? requestId : undefined),
        );
    } catch (error: unknown) {
        if (axios.isAxiosError(error) || error instanceof ZodError) {
            res.status(502).json(unavailable);
            return;
        }
        next(error);
    }
};
