import { randomUUID } from "node:crypto";
import type { Transaction } from "sequelize";
import type { V2Persistence } from "../../../database/v2/persistence.js";
import { serializeDatabaseEntityId } from "../../../shared/contracts/database-scalars.js";
import type { ProductAttributes } from "./catalog.models.js";

/** Every change to what the product form saves moves the version on. Pictures are saved on their own. Call it with the row locked. */
export const nextProductVersion = (product: ProductAttributes): { version: string; updatedAt: Date } =>
    ({ version: String(BigInt(product.version) + 1n), updatedAt: new Date() });

/** Tells the AI service about a product, in the transaction that changes it. */
export const appendCatalogProductEvent = async (
    persistence: V2Persistence, transaction: Transaction, product: ProductAttributes,
    eventType: "catalog.product.upserted" | "catalog.product.deleted",
): Promise<void> => {
    const id = serializeDatabaseEntityId(product.id);
    const payload = {
        product_id: id, name: product.name, description: product.description ?? "",
        price: product.basePrice, images: product.images ?? [], category_id: product.categoryId,
        status: product.status,
    };
    await persistence.sequelize.query(
        `INSERT INTO outbox_events
         (store_id, event_id, event_type, aggregate_type, aggregate_id, payload, occurred_at,
          published_at, attempts, locked_at, last_error, created_at, updated_at)
         VALUES (?, ?, ?, 'product', ?, ?, statement_timestamp(), NULL, 0, NULL, NULL,
                 statement_timestamp(), statement_timestamp())`,
        { replacements: [product.storeId, randomUUID(), eventType, id, JSON.stringify(payload)], transaction },
    );
};
