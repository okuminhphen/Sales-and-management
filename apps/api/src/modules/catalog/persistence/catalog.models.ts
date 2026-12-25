import {
    DataTypes,
    Model,
    type Optional,
    type Sequelize,
} from "sequelize";
import {
    shopKey,
    shopScope,
    v2ModelOptions,
    type V2PersistenceModule,
} from "../../../database/v2/persistence.js";

type Timestamps = { createdAt: Date; updatedAt: Date };
type BigIntId = string;
type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

export type CategoryAttributes = Timestamps & { storeId: BigIntId;
    id: BigIntId; parentId: BigIntId | null; catalogProfileId: BigIntId; code: string; name: string; slug: string;
    description: string | null;
};
export type ProductAttributes = Timestamps & { storeId: BigIntId;
    id: BigIntId; categoryId: BigIntId; name: string; slug: string; description: string | null;
    /** Null only for products made with the old form, which never asked. */
    productKind: string | null;
    attributes: Record<string, unknown>;
    /** Grows with every change, so an editor who read an older state cannot overwrite a newer one. */
    version: string;
    basePrice: string; images: JsonValue | null; status: "draft" | "active" | "inactive";
};
export type SizeAttributes = Timestamps & { id: BigIntId; name: string };
export type ProductVariantAttributes = Timestamps & { storeId: BigIntId;
    id: BigIntId; productId: BigIntId; sku: string;
    /** Only the old product form fills this in. The choices of a SKU are in `variant_values`. */
    sizeId: BigIntId | null;
    /** The choices as "optionId=valueId" in the order of the option ids, or "default" for the only SKU. */
    optionKey: string;
    /** Price of this SKU when it differs from the product. */
    priceOverride: string | null;
    status: "draft" | "active" | "inactive";
};
export type ProductOptionAttributes = { storeId: BigIntId;
    id: BigIntId; productId: BigIntId; code: string; label: string; sortOrder: number;
};
export type ProductOptionValueAttributes = { storeId: BigIntId;
    id: BigIntId; productId: BigIntId; optionId: BigIntId; code: string; label: string;
    numericValue: string | null; sortOrder: number;
};
export type VariantValueAttributes = { storeId: BigIntId;
    productId: BigIntId; variantId: BigIntId; optionId: BigIntId; valueId: BigIntId;
};
export type ReviewAttributes = Timestamps & { storeId: BigIntId;
    id: BigIntId; customerId: BigIntId; productId: BigIntId; orderItemId: BigIntId | null;
    rating: number; reviewText: string | null;
};
export type BannerAttributes = Timestamps & { storeId: BigIntId;
    id: BigIntId; name: string; image: JsonValue | null; targetUrl: string | null;
    status: "draft" | "active" | "inactive";
};

type New<Attributes extends { id: unknown }> = Optional<Attributes, "id">;

const bigintId = () => ({ type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true, allowNull: false });
const timestamps = {
    createdAt: { type: DataTypes.DATE, allowNull: false, field: "created_at" },
    updatedAt: { type: DataTypes.DATE, allowNull: false, field: "updated_at" },
};
const productStatus = () => DataTypes.ENUM("draft", "active", "inactive");

export const createCatalogPersistenceModule = (sequelize: Sequelize): V2PersistenceModule => {
    const Category = sequelize.define<Model<CategoryAttributes, New<CategoryAttributes>>>("Category", {
        ...shopKey(),
        parentId: { type: DataTypes.BIGINT, allowNull: true, field: "parent_id" },
        catalogProfileId: { type: DataTypes.BIGINT, allowNull: false, field: "catalog_profile_id" },
        code: { type: DataTypes.STRING(50), allowNull: false },
        name: { type: DataTypes.STRING(255), allowNull: false },
        slug: { type: DataTypes.STRING(255), allowNull: false },
        description: { type: DataTypes.TEXT, allowNull: true },
        ...timestamps,
    }, v2ModelOptions("categories"));
    const Product = sequelize.define<Model<ProductAttributes, New<ProductAttributes>>>("Product", {
        ...shopKey(),
        categoryId: { type: DataTypes.BIGINT, allowNull: false, field: "category_id" },
        name: { type: DataTypes.STRING(255), allowNull: false },
        slug: { type: DataTypes.STRING(255), allowNull: false },
        description: { type: DataTypes.TEXT, allowNull: true },
        productKind: { type: DataTypes.STRING(50), allowNull: true, field: "product_kind" },
        attributes: { type: DataTypes.JSON, allowNull: false },
        version: { type: DataTypes.BIGINT, allowNull: false },
        basePrice: { type: DataTypes.DECIMAL(19, 4), allowNull: false, field: "base_price" },
        images: { type: DataTypes.JSON, allowNull: true },
        status: { type: productStatus(), allowNull: false },
        ...timestamps,
    }, v2ModelOptions("products"));
    const Size = sequelize.define<Model<SizeAttributes, New<SizeAttributes>>>("Size", {
        id: bigintId(), name: { type: DataTypes.STRING(100), allowNull: false }, ...timestamps,
    }, v2ModelOptions("sizes"));
    const ProductVariant = sequelize.define<Model<ProductVariantAttributes, New<ProductVariantAttributes>>>("ProductVariant", {
        ...shopKey(),
        productId: { type: DataTypes.BIGINT, allowNull: false, field: "product_id" },
        sizeId: { type: DataTypes.BIGINT, allowNull: true, field: "size_id" },
        optionKey: { type: DataTypes.STRING(191), allowNull: false, field: "option_key" },
        priceOverride: { type: DataTypes.DECIMAL(19, 4), allowNull: true, field: "price_override" },
        sku: { type: DataTypes.STRING(100), allowNull: false },
        status: { type: productStatus(), allowNull: false },
        ...timestamps,
    }, v2ModelOptions("product_variants"));
    const ProductOption = sequelize.define<Model<ProductOptionAttributes, New<ProductOptionAttributes>>>("ProductOption", {
        ...shopKey(),
        productId: { type: DataTypes.BIGINT, allowNull: false, field: "product_id" },
        code: { type: DataTypes.STRING(40), allowNull: false },
        label: { type: DataTypes.STRING(100), allowNull: false },
        sortOrder: { type: DataTypes.INTEGER, allowNull: false, field: "sort_order" },
    }, v2ModelOptions("product_options"));
    const ProductOptionValue = sequelize.define<Model<ProductOptionValueAttributes, New<ProductOptionValueAttributes>>>("ProductOptionValue", {
        ...shopKey(),
        productId: { type: DataTypes.BIGINT, allowNull: false, field: "product_id" },
        optionId: { type: DataTypes.BIGINT, allowNull: false, field: "option_id" },
        code: { type: DataTypes.STRING(100), allowNull: false },
        label: { type: DataTypes.STRING(100), allowNull: false },
        numericValue: { type: DataTypes.DECIMAL(12, 2), allowNull: true, field: "numeric_value" },
        sortOrder: { type: DataTypes.INTEGER, allowNull: false, field: "sort_order" },
    }, v2ModelOptions("product_option_values"));
    const VariantValue = sequelize.define<Model<VariantValueAttributes>>("VariantValue", {
        variantId: { type: DataTypes.BIGINT, primaryKey: true, allowNull: false, field: "variant_id" },
        optionId: { type: DataTypes.BIGINT, primaryKey: true, allowNull: false, field: "option_id" },
        productId: { type: DataTypes.BIGINT, primaryKey: true, allowNull: false, field: "product_id" },
        ...shopScope(),
        valueId: { type: DataTypes.BIGINT, allowNull: false, field: "value_id" },
    }, v2ModelOptions("variant_values"));
    const Review = sequelize.define<Model<ReviewAttributes, New<ReviewAttributes>>>("Review", {
        ...shopKey(),
        customerId: { type: DataTypes.BIGINT, allowNull: false, field: "customer_id" },
        productId: { type: DataTypes.BIGINT, allowNull: false, field: "product_id" },
        orderItemId: { type: DataTypes.BIGINT, allowNull: true, field: "order_item_id" },
        rating: { type: DataTypes.INTEGER, allowNull: false },
        reviewText: { type: DataTypes.TEXT, allowNull: true, field: "review_text" },
        ...timestamps,
    }, v2ModelOptions("reviews"));
    const Banner = sequelize.define<Model<BannerAttributes, New<BannerAttributes>>>("Banner", {
        ...shopKey(), name: { type: DataTypes.STRING(255), allowNull: false },
        image: { type: DataTypes.JSON, allowNull: true },
        targetUrl: { type: DataTypes.STRING(1000), allowNull: true, field: "target_url" },
        status: { type: productStatus(), allowNull: false },
        ...timestamps,
    }, v2ModelOptions("banners"));

    return {
        name: "catalog",
        models: [
            { name: "Category", model: Category }, { name: "Product", model: Product },
            { name: "Size", model: Size }, { name: "ProductVariant", model: ProductVariant },
            { name: "ProductOption", model: ProductOption }, { name: "ProductOptionValue", model: ProductOptionValue },
            { name: "VariantValue", model: VariantValue },
            { name: "Review", model: Review }, { name: "Banner", model: Banner },
        ],
        associate: () => {
            Category.belongsTo(Category, { foreignKey: "parentId", as: "parent" });
            Category.hasMany(Category, { foreignKey: "parentId", as: "children" });
            Category.hasMany(Product, { foreignKey: "categoryId", as: "products" });
            Product.belongsTo(Category, { foreignKey: "categoryId", as: "category" });
            Product.hasMany(ProductVariant, { foreignKey: "productId", as: "variants" });
            ProductVariant.belongsTo(Product, { foreignKey: "productId", as: "product" });
            Size.hasMany(ProductVariant, { foreignKey: "sizeId", as: "productVariants" });
            ProductVariant.belongsTo(Size, { foreignKey: "sizeId", as: "size" });
            ProductOption.belongsTo(Product, { foreignKey: "productId", as: "product" });
            ProductOptionValue.belongsTo(ProductOption, { foreignKey: "optionId", as: "option" });
            VariantValue.belongsTo(ProductVariant, { foreignKey: "variantId", as: "variant" });
            VariantValue.belongsTo(ProductOptionValue, { foreignKey: "valueId", as: "value" });
            Product.hasMany(Review, { foreignKey: "productId", as: "reviews" });
            Review.belongsTo(Product, { foreignKey: "productId", as: "product" });
        },
    };
};
