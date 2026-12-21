import { Router, type RequestHandler } from "express";
import { z } from "zod";
import { reportDependencyFailure } from "../../../../observability/dependency-failure.js";
import type { V2AuthenticatedRequest } from "../../../identity-access/interfaces/http/v2-auth.middleware.js";
import { commandKey, createShop, editDraft, entityId, StudioError } from "../../application/studio.contract.js";
import type { StudioRepository } from "../../persistence/studio.repository.js";

type Action = (actor: string, request: V2AuthenticatedRequest) => Promise<unknown>;

const handle = (action: Action, status = 200): RequestHandler => async (request: V2AuthenticatedRequest, response) => {
    response.setHeader("Cache-Control", "private, no-store");
    const fail = (http: number, code: string) => {
        response.status(http).json({ error: { code, message: code, requestId: request.requestId } });
    };
    const actor = request.v2AccessContext?.accountId;
    if (!actor) return fail(401, "UNAUTHENTICATED");
    let pending: Promise<unknown>;
    try {
        pending = action(actor, request);
    } catch (error) {
        if (error instanceof z.ZodError) return fail(400, "INVALID_STUDIO_INPUT");
        return fail(503, "STUDIO_UNAVAILABLE");
    }
    try {
        const data = await pending;
        response.status(status).json({ data });
    } catch (error) {
        if (error instanceof StudioError) return fail(error.status, error.code);
        reportDependencyFailure("store_studio", { name: error instanceof Error ? error.name : "UnknownError" });
        fail(503, "STUDIO_UNAVAILABLE");
    }
};

export const createStudioRouter = (
    auth: RequestHandler, repository: Pick<StudioRepository, "industries" | "list" | "create" | "read" | "save">,
): Router => {
    const router = Router();
    router.get("/industries", auth, handle(() => repository.industries()));
    router.get("/me/stores", auth, handle((actor) => repository.list(actor)));
    router.post("/stores", auth, handle((actor, req) => repository.create(
        actor, commandKey.parse(req.header("Idempotency-Key")), createShop.parse(req.body),
    ), 201));
    router.get("/stores/:storeId/storefront", auth, handle((actor, req) =>
        repository.read(actor, entityId.parse(req.params.storeId))));
    router.put("/stores/:storeId/storefront/draft", auth, handle((actor, req) => repository.save(
        actor, entityId.parse(req.params.storeId), commandKey.parse(req.header("Idempotency-Key")), editDraft.parse(req.body),
    )));
    return router;
};
