import { Router, type Request, type RequestHandler } from "express";
import { z } from "zod";
import { createV2HttpAudit, type V2HttpAuditWriter } from "../../../../observability/v2-http-audit.js";
import { dataEndpoint } from "../../../../shared/http/data-endpoint.js";
import type { V2AuthenticatedRequest } from "../../../identity-access/interfaces/http/v2-auth.middleware.js";
import { inboxActor, type InboxReader, type StaffReplies } from "../../application/shop-inbox.js";
import { customerMessageBodyV2, entityId } from "./conversation-v2.dto.js";

const params = z.strictObject({ id: entityId });
const seq = z.union([z.literal("0"), entityId]);
const limit = z.string().regex(/^\d+$/).transform(Number).pipe(z.int().min(1).max(100));
const cursor = z.preprocess(value => typeof value === "string" && value.length <= 64 ? value.split("|") : null,
    z.tuple([z.iso.datetime({ precision: 3 }).refine(at => !at.startsWith("0000")), entityId]))
    .transform(([at, id]) => ({ at, id }));
const optional = <T extends z.ZodType>(schema: T) => z.preprocess(value => value === "" ? undefined : value, schema.optional());
const list = z.strictObject({
    filter: z.enum(["needs_reply", "all"]).default("needs_reply"), q: z.string().trim().max(255).regex(/^[^\0]*$/).default(""),
    before: optional(cursor), limit: limit.default(20),
});
const history = z.strictObject({ beforeSeq: optional(entityId), limit: limit.default(30) });
const send = z.strictObject({ clientMessageId: customerMessageBodyV2.shape.clientMessageId,
    content: customerMessageBodyV2.shape.message.regex(/^[^\0]*$/), seenSeq: seq.optional() });
const handled = z.strictObject({ seq });
const empty = z.strictObject({});

export const createShopInboxRouter = ({ auth, inbox, replies, audit }: {
    auth: RequestHandler; inbox: InboxReader; replies: StaffReplies; audit?: V2HttpAuditWriter;
}): Router => {
    const router = Router();
    const actor = (req: Request) => inboxActor((req as V2AuthenticatedRequest).v2AccessContext!);
    const name = "communication-ai.shop-inbox";
    router.get("/conversations", auth, dataEndpoint(name, req => inbox.list(actor(req), list.parse(req.query))));
    router.get("/conversations/count", auth, dataEndpoint(name, req => {
        empty.parse(req.query);
        return inbox.count(actor(req));
    }));
    router.get("/conversations/:id/messages", auth, dataEndpoint(name, req =>
        inbox.history(actor(req), params.parse(req.params).id, history.parse(req.query))));
    router.post("/conversations/:id/messages", createV2HttpAudit("conversation.staff.send", audit), auth,
        dataEndpoint(name, async (req, res) => {
            empty.parse(req.query);
            const result = await replies.send(actor(req), params.parse(req.params).id, send.parse(req.body));
            res.status(result.replayed ? 200 : 201);
            return result.message;
        }));
    router.put("/conversations/:id/handled", createV2HttpAudit("conversation.handled", audit), auth,
        dataEndpoint(name, req => {
            empty.parse(req.query);
            return inbox.handled(actor(req), params.parse(req.params).id, handled.parse(req.body).seq);
        }));
    return router;
};
