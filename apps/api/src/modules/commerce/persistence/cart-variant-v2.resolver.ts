import { QueryTypes } from "sequelize";
import type { V2Persistence } from "../../../database/v2/persistence.js";
import { serializeDatabaseEntityId, type EntityId } from "../../../shared/contracts/database-scalars.js";
import type { CartVariantV2Resolver } from "../application/cart-variant-v2.resolver.js";
import type { StoreScope } from "../../stores/application/store-scope.js";

type VariantRow = { id: unknown };

export class SequelizeCartVariantV2Resolver implements CartVariantV2Resolver {
    constructor(private readonly persistence: V2Persistence) {}

    async findActiveId(scope: StoreScope, productId: EntityId, sizeId: EntityId): Promise<EntityId | null> {
        const rows = await this.persistence.sequelize.query<VariantRow>(
            `SELECT product_variants.id AS id
             FROM product_variants
             INNER JOIN products ON products.store_id = product_variants.store_id AND products.id = product_variants.product_id
             WHERE product_variants.product_id = ? AND product_variants.size_id = ?
               AND product_variants.store_id = ?
               AND product_variants.status = 'active' AND products.status = 'active'
             LIMIT 1`,
            { replacements: [productId, sizeId, scope.storeId], type: QueryTypes.SELECT },
        );
        return rows[0] ? serializeDatabaseEntityId(rows[0].id) : null;
    }
}
