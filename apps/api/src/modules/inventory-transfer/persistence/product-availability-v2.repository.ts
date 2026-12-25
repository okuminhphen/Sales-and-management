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
             LEFT JOIN product_variants v ON v.store_id = p.store_id AND v.product_id = p.id AND v.status = 'active'
             LEFT JOIN inventories i ON i.store_id = v.store_id AND i.product_variant_id = v.id
             LEFT JOIN (
                SELECT r.inventory_id, SUM(r.quantity) AS reserved
                FROM inventory_reservations r
                JOIN inventories held ON held.store_id = r.store_id AND held.id = r.inventory_id
                JOIN product_variants hv ON hv.store_id = held.store_id AND hv.id = held.product_variant_id
                WHERE hv.store_id = ? AND hv.product_id = ? AND r.status = 'active'
                GROUP BY r.inventory_id
             ) h ON h.inventory_id = i.id
             WHERE p.store_id = ? AND p.id = ? AND p.status = 'active'
             GROUP BY p.id, v.id ORDER BY v.id`,
            { replacements: [scope.storeId, productId, scope.storeId, productId], type: QueryTypes.SELECT },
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
