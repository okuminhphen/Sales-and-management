import { Router, type Request, type RequestHandler } from "express";
import { z } from "zod";
import { dataEndpoint, RequestProblem } from "../../../../shared/http/data-endpoint.js";
import { entityId } from "../../../stores/application/studio.contract.js";
import { actorOf, keyOf, notCached, shopOf } from "../../../stores/interfaces/http/studio.routes.js";
import { description, intakeRequest, pagePart, runInstruction } from "../../application/assistant.contract.js";
import { DesignerFailed, type StoreDesigner } from "../../application/store-designer.js";
import type { DesignRepository } from "../../persistence/design.repository.js";

const openSession = z.strictObject({ expectedVersion: entityId, description });
const startRun = z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("options"), description }),
    z.strictObject({ kind: z.literal("refine"), candidateId: entityId, instruction: runInstruction, locked: z.array(pagePart).max(5) }),
]);

const application = z.strictObject({ expectedVersion: entityId, candidateId: entityId });
export type Application = Required<z.infer<typeof application>>;
export type OpenSession = Required<z.infer<typeof openSession>>;
export type StartRun = z.infer<typeof startRun>;

/** What an owner asks the assistant. Without a designer everything that would call the model is closed. */
export const createStoreAssistantRouter = (
    auth: RequestHandler, designs: DesignRepository, designer: StoreDesigner | null, intakeLimit: RequestHandler,
): Router => {
    const router = Router();
    const handle = (action: (request: Request) => Promise<unknown>, status = 200) => [notCached, auth, dataEndpoint("store_assistant", action, status)];
    const away = () => new RequestProblem(503, "ASSISTANT_UNAVAILABLE");
    const open = () => { if (!designer) throw away(); return designer; };
    const session = (request: Request) => entityId.parse(request.params.sessionId);

    router.post("/store-intake", notCached, auth, intakeLimit, dataEndpoint("store_assistant", async (request) => {
        const input = intakeRequest.parse(request.body);
        const { result } = await open().intake(input.description, (request as Request & { requestId?: string }).requestId)
            .catch((error: unknown) => { throw error instanceof DesignerFailed ? away() : error; });
        if (result.outcome === "unsupported") throw new RequestProblem(422, "UNSUPPORTED_INDUSTRY");
        return result;
    }));

    const sessions = "/stores/:storeId/design-sessions";
    router.post(sessions, handle(async (request) => {
        open();
        return designs.open(actorOf(request), shopOf(request), keyOf(request), openSession.parse(request.body) as OpenSession);
    }, 202));
    router.get(sessions, handle((request) => designs.latest(actorOf(request), shopOf(request))));
    router.get(`${sessions}/:sessionId`, handle((request) => designs.read(actorOf(request), shopOf(request), session(request))));
    router.post(`${sessions}/:sessionId/runs`, handle(async (request) => {
        open();
        return designs.start(actorOf(request), shopOf(request), session(request), keyOf(request), startRun.parse(request.body));
    }, 202));
    router.post(`${sessions}/:sessionId/runs/:runId/cancel`, handle((request) =>
        designs.cancel(actorOf(request), shopOf(request), session(request), entityId.parse(request.params.runId))));
    router.post(`${sessions}/:sessionId/apply`, handle(async (request) =>
        designs.apply(actorOf(request), shopOf(request), session(request), keyOf(request), application.parse(request.body) as Application)));
    router.post(`${sessions}/:sessionId/discard`, handle((request) => designs.discard(actorOf(request), shopOf(request), session(request))));
    return router;
};
