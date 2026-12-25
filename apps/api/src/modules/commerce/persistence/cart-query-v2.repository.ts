import { QueryTypes } from "sequelize";
import type { V2Persistence } from "../../../database/v2/persistence.js";
import {
    serializeDatabaseEntityId,
    serializeMoney,
    type EntityId,
} from "../../../shared/contracts/database-scalars.js";
import type {
    CartItemView,
    CartListQuery,
    CartPage,
    CartQueryV2Repository,
} from "../application/cart-query-v2.service.js";
import { toCatalogPublicImages } from "../../catalog/application/catalog-public-media.js";
import { choiceLabel, type VariantChoice } from "../../catalog/application/variant-choices.js";
import { variantChoicesSql } from "../../catalog/persistence/variant-choices.sql.js";
import type { StoreScope } from "../../stores/application/store-scope.js";

type CartItemRow = {
    id: unknown;
    productId: unknown;
    productVariantId: unknown;
    sizeId: unknown;
    productName: unknown;
    choices: readonly VariantChoice[];
    unitPrice: unknown;
    quantity: unknown;
    productStatus: unknown;
    variantStatus: unknown;
    images: unknown;
};

const toPublicImages = (value: unknown) => {
    if (typeof value !== "string") return toCatalogPublicImages(value);
    try {
        return toCatalogPublicImages(JSON.parse(value) as unknown);
    } catch {
        return [];
    }
};

const toCartItem = (row: CartItemRow): CartItemView => {
    if (
        typeof row.productName !== "string"
        || typeof row.quantity !== "number"
        || !Number.isSafeInteger(row.quantity)
        || row.quantity <= 0
    ) throw new TypeError("Database cart item has invalid fields.");
    return {
        id: serializeDatabaseEntityId(row.id),
        productId: serializeDatabaseEntityId(row.productId),
        productVariantId: serializeDatabaseEntityId(row.productVariantId),
        sizeId: row.sizeId === null ? null : serializeDatabaseEntityId(row.sizeId),
        productName: row.productName,
        sizeName: choiceLabel(row.choices),
        unitPrice: serializeMoney(row.unitPrice),
        quantity: row.quantity,
        catalogActive: row.productStatus === "active" && row.variantStatus === "active",
        images: toPublicImages(row.images),
    };
};

/** PostgreSQL read adapter scoped by customer ownership; reading does not create a cart. */
export class SequelizeCartQueryV2Repository implements CartQueryV2Repository {
    constructor(private readonly persistence: V2Persistence) {}

    async listByCustomerId(scope: StoreScope, customerId: EntityId, query: CartListQuery): Promise<CartPage> {
        const counts = await this.persistence.sequelize.query<{ totalItems: number | string }>(
            `SELECT COUNT(*) AS "totalItems"
             FROM cart_items
             INNER JOIN carts ON carts.id = cart_items.cart_id
             WHERE cart_items.store_id = ? AND carts.customer_id = ? AND carts.store_id = ?`,
            { replacements: [scope.storeId, customerId, scope.storeId], type: QueryTypes.SELECT },
        );
        const totalItems = Number(counts[0]?.totalItems ?? 0);
        if (!Number.isSafeInteger(totalItems) || totalItems < 0) {
            throw new TypeError("Database cart item count is invalid.");
        }
        const rows = await this.persistence.sequelize.query<CartItemRow>(
            `SELECT cart_items.id AS id,
                    products.id AS "productId",
                    product_variants.id AS "productVariantId",
                    product_variants.size_id AS "sizeId",
                    products.name AS "productName",
                    ${variantChoicesSql("product_variants")} AS choices,
                    COALESCE(product_variants.price_override, products.base_price) AS "unitPrice",
                    products.images AS images,
                    cart_items.quantity AS quantity,
                    products.status AS "productStatus",
                    product_variants.status AS "variantStatus"
             FROM cart_items
             INNER JOIN carts ON carts.id = cart_items.cart_id
             INNER JOIN product_variants ON product_variants.store_id = cart_items.store_id AND product_variants.id = cart_items.product_variant_id
             INNER JOIN products ON products.store_id = cart_items.store_id AND products.id = product_variants.product_id
             WHERE cart_items.store_id = ? AND carts.customer_id = ? AND carts.store_id = ?
             ORDER BY cart_items.id ASC
             LIMIT ? OFFSET ?`,
            {
                replacements: [scope.storeId, customerId, scope.storeId, query.limit, (query.page - 1) * query.limit],
                type: QueryTypes.SELECT,
            },
        );
        return {
            items: rows.map(toCartItem),
            page: query.page,
            limit: query.limit,
            totalItems,
            totalPages: Math.ceil(totalItems / query.limit),
        };
    }
}
