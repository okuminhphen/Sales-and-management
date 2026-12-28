import { Router, type Request, type RequestHandler } from "express";
import multer from "multer";
import { BANNER_IMAGE_MIME_TYPES, MAX_BANNER_IMAGE_BYTES, type CatalogMediaProvider } from "../../../catalog/application/catalog-media-provider.js";
import { uploadPhoto, type PhotoStore } from "../../application/shop-photos.js";
import { dataEndpoint, RequestProblem } from "../../../../shared/http/data-endpoint.js";
import type { V2AuthenticatedRequest } from "../../../identity-access/interfaces/http/v2-auth.middleware.js";
import { chooseRevision, closeShop, commandKey, createShop, editDraft, entityId } from "../../application/studio.contract.js";
import type { StudioRepository } from "../../persistence/studio.repository.js";

export const actorOf = (request: Request): string => (request as V2AuthenticatedRequest).v2AccessContext!.accountId;
export const keyOf = (request: Request): string => commandKey.parse(request.header("Idempotency-Key"));
export const shopOf = (request: Request): string => entityId.parse(request.params.storeId);
/** Drafts and the list of shops are private to one person. */
export const notCached: RequestHandler = (_request, response, next) => {
    response.setHeader("Cache-Control", "private, no-store");
    next();
};

const image = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_BANNER_IMAGE_BYTES, files: 1, fields: 0, parts: 2 },
    fileFilter: (_request, file, done) => done(null, BANNER_IMAGE_MIME_TYPES.has(file.mimetype)),
}).single("image");

/** The shops of an account and the pages of each one. Only its owner reaches a page here. */
export const createStudioRouter = (
    auth: RequestHandler,
    repository: Pick<StudioRepository, "industries" | "list" | "create" | "read" | "save" | "preview" | "publish" | "unpublish" | "restore"> & PhotoStore,
    provider?: CatalogMediaProvider,
): Router => {
    const router = Router();
    const handle = (action: (request: Request) => Promise<unknown>, status = 200) =>
        [notCached, auth, dataEndpoint("store_studio", async (request) => action(request), status)];
    router.get("/industries", handle(() => repository.industries()));
    router.get("/me/stores", handle((request) => repository.list(actorOf(request))));
    router.post("/stores", handle((request) => repository.create(actorOf(request), keyOf(request), createShop.parse(request.body)), 201));

    const page = "/stores/:storeId/storefront";
    router.get(`${page}/assets`, handle(request => repository.photos(actorOf(request), shopOf(request))));
    router.delete(`${page}/assets/:assetId`, handle(request =>
        repository.deletePhoto(actorOf(request), shopOf(request), entityId.parse(request.params.assetId))));
    router.post(`${page}/assets`, handle(async request => {
        const actor = actorOf(request), storeId = shopOf(request), key = keyOf(request);
        await repository.checkEditor(actor, storeId);
        if (!provider) throw new RequestProblem(503, "MEDIA_UNAVAILABLE");
        await new Promise<void>((resolve, reject) => image(request, request.res!, (error?: unknown) => {
            if (!error) return resolve();
            reject(new RequestProblem(400, error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE" ? "PHOTO_TOO_LARGE" : "INVALID_PHOTO"));
        }));
        return uploadPhoto(repository, provider, actor, storeId, key, request.file);
    }, 201));
    router.get(page, handle((request) => repository.read(actorOf(request), shopOf(request))));
    router.get(`${page}/revisions/:revisionId/preview`, handle((request) =>
        repository.preview(actorOf(request), shopOf(request), entityId.parse(request.params.revisionId))));
    router.put(`${page}/draft`, handle((request) =>
        repository.save(actorOf(request), shopOf(request), keyOf(request), editDraft.parse(request.body))));
    router.post(`${page}/publish`, handle((request) =>
        repository.publish(actorOf(request), shopOf(request), keyOf(request), chooseRevision.parse(request.body))));
    router.post(`${page}/unpublish`, handle((request) =>
        repository.unpublish(actorOf(request), shopOf(request), keyOf(request), closeShop.parse(request.body))));
    router.post(`${page}/restore`, handle((request) =>
        repository.restore(actorOf(request), shopOf(request), keyOf(request), chooseRevision.parse(request.body))));
    return router;
};
