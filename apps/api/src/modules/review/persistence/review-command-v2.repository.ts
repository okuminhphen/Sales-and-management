import { QueryTypes, UniqueConstraintError } from "sequelize";
import type { V2Persistence } from "../../../database/v2/persistence.js";
import {
    serializeDatabaseEntityId,
    type EntityId,
} from "../../../shared/contracts/database-scalars.js";
import type { StoreScope } from "../../stores/application/store-scope.js";
import type {
    CreateReviewOutcome,
    ReviewCommandV2Repository,
} from "../application/review-command-v2.service.js";

type IdRow = { id: unknown };

/** PostgreSQL adapter: unique(customer_id, product_id) arbitrates concurrent submissions. */
export class SequelizeReviewCommandV2Repository implements ReviewCommandV2Repository {
    constructor(private readonly persistence: V2Persistence) {}

    async create(
        scope: StoreScope, customerId: EntityId, productId: EntityId, rating: number, comment: string,
    ): Promise<CreateReviewOutcome> {
        const products = await this.persistence.sequelize.query<IdRow>(
            "SELECT id FROM products WHERE id = ? AND store_id = ?",
            { replacements: [productId, scope.storeId], type: QueryTypes.SELECT },
        );
        if (!products[0]) return { kind: "product_not_found" };

        try {
            await this.persistence.sequelize.query(
                `INSERT INTO reviews
                 (store_id, customer_id, product_id, order_item_id, rating, review_text, created_at, updated_at)
                 VALUES (?, ?, ?, NULL, ?, ?, statement_timestamp(), statement_timestamp())`,
                { replacements: [scope.storeId, customerId, productId, rating, comment] },
            );
        } catch (error) {
            if (error instanceof UniqueConstraintError) return { kind: "already_reviewed" };
            throw error;
        }

        const rows = await this.persistence.sequelize.query<IdRow>(
            "SELECT id FROM reviews WHERE store_id = ? AND customer_id = ? AND product_id = ?",
            { replacements: [scope.storeId, customerId, productId], type: QueryTypes.SELECT },
        );
        if (!rows[0]) throw new Error("Created review could not be read.");
        return { kind: "created", reviewId: serializeDatabaseEntityId(rows[0].id) };
    }
}
