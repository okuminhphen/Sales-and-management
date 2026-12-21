import { QueryTypes } from "sequelize";
import type { V2Persistence } from "../../../database/v2/persistence.js";
import { serializeDatabaseEntityId, serializeMoney, type EntityId } from "../../../shared/contracts/database-scalars.js";
import type { FavoritesRepository } from "../application/favorites-v2.service.js";
import { toCatalogPublicImages } from "../../catalog/application/catalog-public-media.js";

export class SequelizeFavoritesV2Repository implements FavoritesRepository {
    constructor(private readonly persistence: V2Persistence) {}
    async set(customerId: EntityId, productId: EntityId, liked: boolean): Promise<boolean | null> {
        return this.persistence.inTransaction(async transaction => {
            const eligible = await this.persistence.sequelize.query<{ id: unknown }>(
                `SELECT p.id FROM products p INNER JOIN customers c ON c.id = ? AND c.status = 'active'
                 WHERE p.id = ? AND (? = FALSE OR p.status = 'active') FOR UPDATE`,
                { replacements: [customerId, productId, liked], transaction, type: QueryTypes.SELECT });
            if (!eligible.length) return null;
            const old = await this.persistence.sequelize.query<{ liked: boolean | number }>(
                "SELECT is_liked AS liked FROM customer_product_stats WHERE customer_id = ? AND product_id = ? FOR UPDATE",
                { replacements: [customerId, productId], transaction, type: QueryTypes.SELECT });
            if ((old[0]?.liked === true || old[0]?.liked === 1) === liked) return liked;
            await this.persistence.sequelize.query(
                `INSERT INTO customer_product_stats (customer_id, product_id, view_count, is_liked, last_viewed_at, updated_at)
                 VALUES (?, ?, 0, ?, NULL, statement_timestamp()) ON CONFLICT (customer_id, product_id) DO UPDATE SET is_liked = EXCLUDED.is_liked, updated_at = statement_timestamp()`,
                { replacements: [customerId, productId, liked], transaction });
            await this.persistence.sequelize.query(
                `INSERT INTO behavior_events (customer_id, anonymous_session_id, product_id, event_type, event_data, occurred_at, created_at)
                 VALUES (?, NULL, ?, ?, NULL, statement_timestamp(), statement_timestamp())`,
                { replacements: [customerId, productId, liked ? "product_like" : "product_unlike"], transaction });
            return liked;
        });
    }
    async list(customerId: EntityId, page: number, limit: number) {
        return this.persistence.inTransaction(async transaction => {
            const from = "FROM customer_product_stats s INNER JOIN products p ON p.id = s.product_id WHERE s.customer_id = ? AND s.is_liked = TRUE AND p.status = 'active'";
            const counts = await this.persistence.sequelize.query<{ total: number | string }>(`SELECT COUNT(*) AS total ${from}`, { replacements: [customerId], transaction, type: QueryTypes.SELECT });
            const rows = await this.persistence.sequelize.query<{ id: unknown; name: string; price: string; images: string | string[] | null }>(
                `SELECT p.id, p.name, p.base_price AS price, p.images ${from} ORDER BY s.updated_at DESC, p.id DESC LIMIT ? OFFSET ?`,
                { replacements: [customerId, limit, (page - 1) * limit], transaction, type: QueryTypes.SELECT });
            return { totalItems: Number(counts[0]?.total ?? 0), items: rows.map(row => ({ id: serializeDatabaseEntityId(row.id), name: row.name,
                price: serializeMoney(row.price), images: toCatalogPublicImages(typeof row.images === "string" ? JSON.parse(row.images) as unknown : row.images).map(image => image.url) })) };
        });
    }
}
