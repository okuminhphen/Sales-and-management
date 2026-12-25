import { QueryTypes } from "sequelize";
import type { V2Persistence } from "../../../database/v2/persistence.js";
import { serializeDatabaseEntityId } from "../../../shared/contracts/database-scalars.js";
import type {
    CatalogProductVariant,
    CatalogProductVariantV2Repository,
} from "../application/catalog-product-variant-query-v2.service.js";
import { choiceLabel, type VariantChoice } from "../application/variant-choices.js";
import { variantChoicesSql } from "./variant-choices.sql.js";
import type { StoreScope } from "../../stores/application/store-scope.js";

type VariantRow = {
    id: unknown | null;
    productId: unknown;
    sizeId: unknown;
    choices: readonly VariantChoice[];
};

const toCatalogProductVariant = (variant: VariantRow): CatalogProductVariant => ({
    id: serializeDatabaseEntityId(variant.id),
    productId: serializeDatabaseEntityId(variant.productId),
    sizeId: variant.sizeId === null ? null : serializeDatabaseEntityId(variant.sizeId),
    sizeName: choiceLabel(variant.choices),
});

/**
 * PostgreSQL adapter for selectable variants. One status-constrained query makes
 * inactive/draft parents indistinguishable from absent products at this boundary.
 */
export class SequelizeCatalogProductVariantV2Repository implements CatalogProductVariantV2Repository {
    constructor(private readonly persistence: V2Persistence) {}

    async listActiveForProduct(scope: StoreScope, productId: string): Promise<readonly CatalogProductVariant[] | null> {
        const rows = await this.persistence.sequelize.query<VariantRow>(
            `SELECT
                product_variants.id AS id,
                products.id AS "productId",
                product_variants.size_id AS "sizeId",
                ${variantChoicesSql("product_variants")} AS choices
            FROM products
            LEFT JOIN product_variants
              ON product_variants.store_id = products.store_id
             AND product_variants.product_id = products.id
             AND product_variants.status = 'active'
            WHERE products.store_id = ?
              AND products.id = ?
              AND products.status = 'active'
            ORDER BY product_variants.id ASC`,
            { replacements: [scope.storeId, productId], type: QueryTypes.SELECT },
        );
        if (rows.length === 0) return null;
        return rows
            .filter((row): row is VariantRow & { id: NonNullable<VariantRow["id"]> } => row.id !== null)
            .map(toCatalogProductVariant);
    }
}
