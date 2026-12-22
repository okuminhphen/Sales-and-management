import type { V2Persistence } from "../../../database/v2/persistence.js";
import {
    serializeDatabaseEntityId,
    serializeMoney,
} from "../../../shared/contracts/database-scalars.js";
import { toCatalogPublicImages } from "../application/catalog-public-media.js";
import type {
    CatalogProduct,
    CatalogProductListQuery,
    CatalogProductPage,
    CatalogProductV2Repository,
} from "../application/catalog-product-query-v2.service.js";
import type { ProductAttributes } from "./catalog.models.js";
import { getCatalogModel, type CatalogModel } from "./catalog.model-types.js";
import type { StoreScope } from "../../stores/application/store-scope.js";

const toCatalogProduct = (product: ProductAttributes): CatalogProduct => ({
    id: serializeDatabaseEntityId(product.id),
    categoryId: serializeDatabaseEntityId(product.categoryId),
    name: product.name,
    slug: product.slug,
    description: product.description,
    basePrice: serializeMoney(product.basePrice),
    images: toCatalogPublicImages(product.images),
});

/** PostgreSQL adapter for public active product reads; inventory is intentionally not joined here. */
export class SequelizeCatalogProductV2Repository implements CatalogProductV2Repository {
    private readonly product: CatalogModel<ProductAttributes>;

    constructor(persistence: V2Persistence) {
        this.product = getCatalogModel<ProductAttributes>(persistence, "Product");
    }

    async findActiveById(scope: StoreScope, productId: string): Promise<CatalogProduct | null> {
        const product = await this.product.findOne({ where: { storeId: scope.storeId, id: productId, status: "active" } });
        return product ? toCatalogProduct(product.dataValues) : null;
    }

    async listActive(scope: StoreScope, query: CatalogProductListQuery): Promise<CatalogProductPage> {
        const { count, rows } = await this.product.findAndCountAll({
            where: { storeId: scope.storeId, status: "active",
                ...(query.categoryId === undefined ? {} : { categoryId: query.categoryId }) },
            offset: (query.page - 1) * query.limit,
            limit: query.limit,
            order: [["createdAt", "DESC"], ["id", "DESC"]],
        });
        return {
            products: rows.map((product) => toCatalogProduct(product.dataValues)),
            page: query.page,
            limit: query.limit,
            totalItems: count,
            totalPages: Math.ceil(count / query.limit),
        };
    }
}
