import { Router, type RequestHandler } from "express";
import { dataEndpoint, RequestProblem } from "../../../../shared/http/data-endpoint.js";
import type { V2AuthenticatedRequest } from "../../../identity-access/interfaces/http/v2-auth.middleware.js";
import { changeStatus } from "../../application/studio.contract.js";
import type { StudioRepository } from "../../persistence/studio.repository.js";
import { actorOf, keyOf, notCached, shopOf } from "./studio.routes.js";

/** Commands of the platform itself. Nobody else learns that they exist. */
export const createPlatformRouter = (auth: RequestHandler, repository: Pick<StudioRepository, "setStatus">): Router => {
    const router = Router();
    for (const action of ["suspend", "resume"] as const) {
        router.post(`/platform/stores/:storeId/${action}`, notCached, auth, dataEndpoint("store_platform", async (request) => {
            const { grants } = (request as V2AuthenticatedRequest).v2AccessContext!;
            if (!grants.some(({ roleCode, scope }) => roleCode === "SUPER_ADMIN" && scope.type === "global")) throw new RequestProblem(404, "NOT_FOUND");
            return repository.setStatus(actorOf(request), shopOf(request), action, keyOf(request), changeStatus.parse(request.body));
        }));
    }
    return router;
};
