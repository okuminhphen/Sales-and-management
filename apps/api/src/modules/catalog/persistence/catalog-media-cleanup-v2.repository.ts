import { QueryTypes } from "sequelize";
import type { V2Persistence } from "../../../database/v2/persistence.js";
import { serializeDatabaseEntityId, type EntityId } from "../../../shared/contracts/database-scalars.js";
import type { CatalogMediaCleanupJob, CatalogMediaCleanupV2Repository } from
    "../application/catalog-media-cleanup-v2.worker.js";
import type { StoreScope } from "../../stores/application/store-scope.js";

type CleanupRow = { id: unknown; storeId: unknown; aggregateId: string; eventType: string; attempts: number };

/** Uses the existing V2 outbox table; a stale lease is reclaimed after one minute. */
export class SequelizeCatalogMediaCleanupV2Repository implements CatalogMediaCleanupV2Repository {
    constructor(private readonly persistence: V2Persistence) {}

    async claimNext(): Promise<CatalogMediaCleanupJob | null> {
        return this.persistence.inTransaction(async (transaction) => {
            const rows = await this.persistence.sequelize.query<CleanupRow>(
                `/* every shop: one worker cleans up for all of them */
                 SELECT id, store_id AS "storeId", aggregate_id AS "aggregateId", event_type AS "eventType", attempts
                 FROM outbox_events
                 WHERE published_at IS NULL
                   AND (attempts < 20 OR event_type IN ('catalog.shop.media_upload_reserved', 'catalog.shop.media_cleanup_requested'))
                   AND (locked_at IS NULL OR locked_at < statement_timestamp() -
                       CASE WHEN attempts >= 20 THEN INTERVAL '1 HOUR' ELSE INTERVAL '60 SECOND' END)
                   AND (event_type IN ('catalog.banner.media_cleanup_requested', 'catalog.product.media_cleanup_requested', 'catalog.shop.media_cleanup_requested')
                        OR (event_type IN ('catalog.banner.media_upload_reserved', 'catalog.product.media_upload_reserved', 'catalog.shop.media_upload_reserved')
                            AND created_at < statement_timestamp() - INTERVAL '5 MINUTE'))
                 ORDER BY id ASC LIMIT 1 FOR UPDATE SKIP LOCKED`,
                { type: QueryTypes.SELECT, transaction },
            );
            const row = rows[0];
            if (!row) return null;
            await this.persistence.sequelize.query(
                `UPDATE outbox_events
                 SET attempts = attempts + 1, locked_at = statement_timestamp(), updated_at = statement_timestamp()
                 WHERE store_id = ? AND id = ?`,
                { replacements: [row.storeId, row.id], transaction },
            );
            return {
                id: serializeDatabaseEntityId(row.id),
                storeId: serializeDatabaseEntityId(row.storeId),
                publicId: row.aggregateId,
                kind: row.eventType.endsWith("media_upload_reserved")
                    ? "upload_reserved" : "cleanup_requested",
                attempts: row.attempts + 1,
            };
        });
    }

    async isReferenced(publicId: string, scope?: StoreScope): Promise<boolean> {
        if (publicId.startsWith("shop-photos/")) {
            if (!scope) throw new Error("Missing shop for photo cleanup");
            const photos = await this.persistence.sequelize.query("SELECT id FROM store_assets WHERE store_id = ? AND provider_key = ?",
                { replacements: [scope.storeId, publicId], type: QueryTypes.SELECT });
            return photos.length > 0;
        }
        const rows = await this.persistence.sequelize.query<{ id: unknown }>(
            `/* every shop: deleting a picture cannot be undone, so nobody may still show it */
             SELECT id FROM banners
             WHERE image->>'publicId' = ?
             UNION ALL
             SELECT products.id FROM products
             JOIN JSON_TABLE(products.images, '$[*]'
                 COLUMNS (public_id VARCHAR(128) PATH '$.publicId')) AS product_image
               ON product_image.public_id = ?
             LIMIT 1`,
            { replacements: [publicId, publicId], type: QueryTypes.SELECT },
        );
        return rows.length > 0;
    }

    async markCompleted(scope: StoreScope, id: EntityId): Promise<void> {
        await this.persistence.sequelize.query(
            `UPDATE outbox_events SET published_at = statement_timestamp(), locked_at = NULL,
                 last_error = NULL, updated_at = statement_timestamp()
             WHERE store_id = ? AND id = ? AND published_at IS NULL`,
            { replacements: [scope.storeId, id] },
        );
    }

    async markFailed(scope: StoreScope, id: EntityId, error: string): Promise<void> {
        await this.persistence.sequelize.query(
            `UPDATE outbox_events SET last_error = ?, updated_at = statement_timestamp()
             WHERE store_id = ? AND id = ? AND published_at IS NULL`,
            { replacements: [error.slice(0, 100), scope.storeId, id] },
        );
    }
}
