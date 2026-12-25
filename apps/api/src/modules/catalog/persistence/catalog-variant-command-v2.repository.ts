import { UniqueConstraintError } from "sequelize";
import type { Model, ModelStatic, Transaction } from "sequelize";
import type { V2Persistence } from "../../../database/v2/persistence.js";
import { serializeDatabaseEntityId, type EntityId } from "../../../shared/contracts/database-scalars.js";
import type {
    CatalogVariantCommandV2Repository, VariantCommandOutcome, VariantCreateV2, VariantPatchV2,
} from "../application/catalog-variant-command-v2.service.js";
import type { ProductAttributes, ProductOptionAttributes, ProductOptionValueAttributes, ProductVariantAttributes,
    SizeAttributes, VariantValueAttributes } from "./catalog.models.js";
import { getCatalogModel, type CatalogModel } from "./catalog.model-types.js";
import { appendCatalogProductEvent, nextProductVersion } from "./catalog-product-command-v2.repository.js";
import type { StoreScope } from "../../stores/application/store-scope.js";

/** Product row lock serializes variant changes with product metadata and outbox projection. */
export class SequelizeCatalogVariantCommandV2Repository implements CatalogVariantCommandV2Repository {
    private readonly product: CatalogModel<ProductAttributes>;
    private readonly size: CatalogModel<SizeAttributes>;
    private readonly variant: CatalogModel<ProductVariantAttributes>;
    private readonly option: CatalogModel<ProductOptionAttributes>;
    private readonly value: CatalogModel<ProductOptionValueAttributes>;
    private readonly picked: ModelStatic<Model<VariantValueAttributes>>;

    constructor(private readonly persistence: V2Persistence) {
        this.product = getCatalogModel<ProductAttributes>(persistence, "Product");
        this.size = getCatalogModel<SizeAttributes>(persistence, "Size");
        this.variant = getCatalogModel<ProductVariantAttributes>(persistence, "ProductVariant");
        this.option = getCatalogModel<ProductOptionAttributes>(persistence, "ProductOption");
        this.value = getCatalogModel<ProductOptionValueAttributes>(persistence, "ProductOptionValue");
        this.picked = persistence.models.get("VariantValue") as ModelStatic<Model<VariantValueAttributes>>;
    }

    private async lockProduct(scope: StoreScope, productId: EntityId, transaction: Transaction) {
        return this.product.findOne({
            where: { storeId: scope.storeId, id: productId }, transaction, lock: transaction.LOCK.UPDATE });
    }

    /** The old form knows one choice, the size. It is stored like any other choice, so every reader sees one model. */
    private async sizeValue(scope: StoreScope, productId: EntityId, name: string, transaction: Transaction) {
        const own = { storeId: scope.storeId, productId };
        const option = await this.option.findOne({ where: { ...own, code: "size" }, transaction })
            ?? await this.option.create({ ...own, code: "size", label: "Cỡ", sortOrder: 0 }, { transaction });
        const optionId = option.dataValues.id;
        const code = name.toLowerCase();
        const value = await this.value.findOne({ where: { ...own, optionId, code }, transaction })
            ?? await this.value.create({ ...own, optionId, code, label: name, numericValue: null,
                sortOrder: await this.value.count({ where: { ...own, optionId }, transaction }) }, { transaction });
        return { optionId, valueId: value.dataValues.id };
    }

    async create(scope: StoreScope, productId: EntityId, input: VariantCreateV2): Promise<VariantCommandOutcome> {
        try {
            return await this.persistence.inTransaction(async (transaction) => {
                const product = await this.lockProduct(scope, productId, transaction);
                if (!product) return { kind: "product_not_found" };
                // This form only knows sizes, so it cannot name every choice of such a product.
                if (product.dataValues.productKind !== null) return { kind: "variant_conflict" };
                const size = await this.size.findByPk(input.sizeId, { transaction });
                if (!size) return { kind: "size_not_found" };
                const { optionId, valueId } = await this.sizeValue(scope, productId, size.dataValues.name, transaction);
                const now = new Date();
                const variant = await this.variant.create({
                    storeId: scope.storeId, productId, sizeId: input.sizeId, optionKey: `${optionId}=${valueId}`, priceOverride: null,
                    sku: input.sku, status: input.status, createdAt: now, updatedAt: now,
                }, { transaction });
                await this.picked.create({ storeId: scope.storeId, productId, variantId: variant.dataValues.id, optionId, valueId },
                    { transaction });
                await product.update(nextProductVersion(product.dataValues), { transaction });
                await appendCatalogProductEvent(this.persistence, transaction, product.dataValues, "catalog.product.upserted");
                return { kind: "created", id: serializeDatabaseEntityId(variant.dataValues.id) };
            });
        } catch (error) {
            if (error instanceof UniqueConstraintError) return { kind: "variant_conflict" };
            throw error;
        }
    }

    async update(
        scope: StoreScope, productId: EntityId, variantId: EntityId, patch: VariantPatchV2,
    ): Promise<VariantCommandOutcome> {
        try {
            return await this.persistence.inTransaction(async (transaction) => {
                const product = await this.lockProduct(scope, productId, transaction);
                if (!product) return { kind: "product_not_found" };
                const variant = await this.variant.findOne({ where: { storeId: scope.storeId, id: variantId, productId },
                    transaction, lock: transaction.LOCK.UPDATE });
                if (!variant) return { kind: "variant_not_found" };
                await variant.update({ ...patch, updatedAt: new Date() }, { transaction });
                await product.update(nextProductVersion(product.dataValues), { transaction });
                await appendCatalogProductEvent(this.persistence, transaction, product.dataValues, "catalog.product.upserted");
                return { kind: "updated", id: variantId };
            });
        } catch (error) {
            if (error instanceof UniqueConstraintError) return { kind: "variant_conflict" };
            throw error;
        }
    }

    async deactivate(scope: StoreScope, productId: EntityId, variantId: EntityId): Promise<VariantCommandOutcome> {
        return this.persistence.inTransaction(async (transaction) => {
            const product = await this.lockProduct(scope, productId, transaction);
            if (!product) return { kind: "product_not_found" };
            const variant = await this.variant.findOne({ where: { storeId: scope.storeId, id: variantId, productId },
                transaction, lock: transaction.LOCK.UPDATE });
            if (!variant) return { kind: "variant_not_found" };
            if (variant.dataValues.status !== "inactive") {
                await variant.update({ status: "inactive", updatedAt: new Date() }, { transaction });
                await product.update(nextProductVersion(product.dataValues), { transaction });
                await appendCatalogProductEvent(this.persistence, transaction, product.dataValues, "catalog.product.upserted");
            }
            return { kind: "deactivated" };
        });
    }
}
