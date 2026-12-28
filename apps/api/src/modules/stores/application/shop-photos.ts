import { createHash, randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { RequestProblem } from "../../../shared/http/data-endpoint.js";
import { reportDependencyFailure } from "../../../observability/dependency-failure.js";
import { BANNER_IMAGE_MIME_TYPES, MAX_BANNER_IMAGE_BYTES, hasCatalogImageSignature,
    type CatalogMediaProvider, type MediaUploadInput } from "../../catalog/application/catalog-media-provider.js";

export const photoLimit = 100;
export type ShopPhoto = { id: string; url: string };
export type PhotoCommand = { actor: string; storeId: string; key: string; hash: string; publicId: string };
export interface PhotoStore {
    checkEditor(actor: string, storeId: string): Promise<void>;
    deletePhoto(actor: string, storeId: string, assetId: string): Promise<null>;
    photos(actor: string, storeId: string): Promise<ShopPhoto[]>;
    reservePhoto(command: PhotoCommand): Promise<ShopPhoto | "waiting" | "reserved">;
    abandonPhoto(command: PhotoCommand): Promise<void>;
    finishPhoto(command: PhotoCommand, url: string): Promise<ShopPhoto>;
}

/** Never hold a transaction while waiting for the provider or a concurrent request. */
export async function uploadPhoto(store: PhotoStore, provider: CatalogMediaProvider, actor: string, storeId: string,
    key: string, file: MediaUploadInput | undefined): Promise<ShopPhoto> {
    if (!file || !BANNER_IMAGE_MIME_TYPES.has(file.mimetype) || !hasCatalogImageSignature(file)
        || file.buffer.length > MAX_BANNER_IMAGE_BYTES) throw new RequestProblem(400, "INVALID_PHOTO");
    const hash = createHash("sha256").update(file.mimetype).update(file.buffer).digest("hex");
    const publicId = `shop-photos/${storeId}/${randomUUID()}`;
    const command = { actor, storeId, key, hash, publicId };
    let reserved = await store.reservePhoto(command);
    // Most double submits can get the receipt directly. Slow uploads can be retried with the same key.
    for (let i = 0; reserved === "waiting" && i < 5; i++) {
        await delay(100 * (i + 1));
        reserved = await store.reservePhoto(command);
    }
    if (reserved === "waiting") throw new RequestProblem(409, "PHOTO_IN_PROGRESS");
    if (reserved !== "reserved") return reserved;

    let url: string;
    try {
        const result = await provider.upload(file, publicId);
        if (result.kind !== "uploaded" || result.asset.publicId !== publicId) throw new Error("Photo upload failed");
        url = result.asset.url;
    } catch (error) {
        reportDependencyFailure("stores.photo", error);
        await store.abandonPhoto(command);
        throw new RequestProblem(503, "MEDIA_UNAVAILABLE");
    }
    return store.finishPhoto(command, url);
}
