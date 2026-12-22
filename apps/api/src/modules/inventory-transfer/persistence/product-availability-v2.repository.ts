import { QueryTypes } from "sequelize";
import type { V2Persistence } from "../../../database/v2/persistence.js";
import { serializeDatabaseEntityId, type EntityId } from "../../../shared/contracts/database-scalars.js";
import type { StoreScope } from "../../stores/application/store-scope.js";
import type { ProductAvailabilityV2Repository, PublicVariantAvailability } from "../application/product-availability-v2.service.js";

type AvailabilityRow = { productId: unknown; variantId: unknown | null; available: unknown };

export class SequelizeProductAvailabilityV2Repository implements ProductAvailabilityV2Repository {
    constructor(private readonly persistence: V2Persistence) {}

    async list(scope: StoreScope, productId: EntityId): Promise<readonly PublicVariantAvailability[] | null> {
        // MAX reflects a single pickup location. SUM would allow quantities no branch can fulfill.
        // Active holds remain unavailable until released, even if their expiry worker is delayed.
        const rows = await this.persistence.sequelize.query<AvailabilityRow>(
            `SELECT p.id AS "productId", v.id AS "variantId",
                    COALESCE(MAX(GREATEST(i.stock - COALESCE(h.reserved, 0), 0)), 0) AS available
             FROM products p
             LEFT JOIN product_variants v ON v.product_id = p.id AND v.status = 'active'
             LEFT JOIN inventories i ON i.product_variant_id = v.id
             LEFT JOIN (
                SELECT r.inventory_id, SUM(r.quantity) AS reserved
                FROM inventory_reservations r
                JOIN inventories held ON held.id = r.inventory_id
                JOIN product_variants hv ON hv.id = held.product_variant_id
                WHERE hv.product_id = ? AND r.status = 'active'
                GROUP BY r.inventory_id
             ) h ON h.inventory_id = i.id
             WHERE p.id = ? AND p.store_id = ? AND p.status = 'active'
             GROUP BY p.id, v.id ORDER BY v.id`,
            { replacements: [productId, productId, scope.storeId], type: QueryTypes.SELECT },
        );
        if (rows.length === 0) return null;
        return rows.filter(row => row.variantId !== null).map(row => {
            const available = typeof row.available === "string" && /^\d+$/.test(row.available)
                ? Number(row.available) : row.available;
            if (typeof available !== "number" || !Number.isSafeInteger(available) || available < 0) {
                throw new TypeError("Invalid availability quantity");
            }
            return { variantId: serializeDatabaseEntityId(row.variantId), available };
        });
    }
}
