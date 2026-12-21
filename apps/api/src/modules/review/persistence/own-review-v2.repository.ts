import { QueryTypes } from "sequelize";
import type { V2Persistence } from "../../../database/v2/persistence.js";
import { serializeDatabaseEntityId, type EntityId } from "../../../shared/contracts/database-scalars.js";
import type { OwnReviewRepository } from "../application/own-review-v2.service.js";

export class SequelizeOwnReviewV2Repository implements OwnReviewRepository {
    constructor(private readonly persistence: V2Persistence) {}
    async find(customerId: EntityId, productId: EntityId) {
        const rows = await this.persistence.sequelize.query<{ id: unknown; rating: number; comment: string }>(
            "SELECT id, rating, review_text AS comment FROM reviews WHERE customer_id = ? AND product_id = ?",
            { replacements: [customerId, productId], type: QueryTypes.SELECT });
        return rows[0] ? { ...rows[0], id: serializeDatabaseEntityId(rows[0].id) } : null;
    }
    async update(customerId: EntityId, reviewId: EntityId, rating: number, comment: string) {
        return this.change(customerId, reviewId, { rating, comment });
    }
    async remove(customerId: EntityId, reviewId: EntityId) { return this.change(customerId, reviewId); }
    private async change(customerId: EntityId, reviewId: EntityId, input?: { rating: number; comment: string }): Promise<boolean> {
        return this.persistence.inTransaction(async transaction => {
            const owned = await this.persistence.sequelize.query<{ id: unknown }>("SELECT id FROM reviews WHERE id = ? AND customer_id = ? FOR UPDATE", { replacements: [reviewId, customerId], transaction, type: QueryTypes.SELECT });
            if (!owned.length) return false;
            await this.persistence.sequelize.query(input ? "UPDATE reviews SET rating = ?, review_text = ?, updated_at = statement_timestamp() WHERE id = ? AND customer_id = ?" : "DELETE FROM reviews WHERE id = ? AND customer_id = ?",
                { replacements: input ? [input.rating, input.comment, reviewId, customerId] : [reviewId, customerId], transaction });
            return true;
        });
    }
}
