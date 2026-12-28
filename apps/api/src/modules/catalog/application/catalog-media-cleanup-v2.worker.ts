import type { EntityId } from "../../../shared/contracts/database-scalars.js";
import type { StoreScope } from "../../stores/application/store-scope.js";
import { isOwnedCatalogAsset, type CatalogMediaProvider } from "./catalog-media-provider.js";

export type CatalogMediaCleanupJob = {
    id: EntityId;
    storeId: EntityId;
    publicId: string;
    kind: "upload_reserved" | "cleanup_requested";
    attempts: number;
};

export interface CatalogMediaCleanupV2Repository {
    claimNext: () => Promise<CatalogMediaCleanupJob | null>;
    isReferenced: (publicId: string, scope: StoreScope) => Promise<boolean>;
    markCompleted: (scope: StoreScope, id: EntityId) => Promise<void>;
    markFailed: (scope: StoreScope, id: EntityId, error: string) => Promise<void>;
}

/** Processes catalog-owned media jobs; Cloudinary deletion is idempotent on retry. */
export class CatalogMediaCleanupV2Worker {
    constructor(private readonly dependencies: {
        repository: CatalogMediaCleanupV2Repository;
        mediaProvider: CatalogMediaProvider;
    }) {}

    async runOnce(): Promise<boolean> {
        const job = await this.dependencies.repository.claimNext();
        if (!job) return false;

        try {
            if (!isOwnedCatalogAsset(job.publicId) || (job.publicId.startsWith("shop-photos/") && !job.publicId.startsWith(`shop-photos/${job.storeId}/`))) {
                await this.dependencies.repository.markFailed(job, job.id, "invalid_public_id");
                return true;
            }
            if (await this.dependencies.repository.isReferenced(job.publicId, job)) {
                await this.dependencies.repository.markCompleted(job, job.id);
                return true;
            }
            const result = await this.dependencies.mediaProvider.delete(job.publicId);
            if (result.kind === "deleted" || result.kind === "not_found") {
                await this.dependencies.repository.markCompleted(job, job.id);
            } else {
                await this.dependencies.repository.markFailed(job, job.id, "provider_error");
            }
        } catch {
            // A failed DB acknowledgement leaves the lease to expire for an idempotent retry.
            await this.dependencies.repository.markFailed(job, job.id, "cleanup_exception");
        }
        return true;
    }
}
