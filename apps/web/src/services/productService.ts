import axios from "../middlewares/axiosConfig";
import type { ProductDto, RecommendationProductDto } from "../types/catalog";
import type { ApiEnvelope, EntityId } from "../types/http";
import { parseV2CatalogProduct } from "./catalog-v2.contract";
import { parseV2EntityId } from "./database-v2.contract";
import { loadCatalogDirectory } from "./catalogDirectory";

type ProductVariant = { id: string; productId: string; sizeId: string; sizeName: string };

export type VariantAvailability = { variantId: string; available: number };
export const getProductAvailability = async (productId: EntityId): Promise<VariantAvailability[]> => {
  const id = parseV2EntityId(productId);
  if (!id) throw new TypeError("Invalid product ID");
  const response = await axios.get<ApiEnvelope<unknown>>(`/product/${id}/availability`);
  if (Number(response.data.EC) !== 0 || !Array.isArray(response.data.DT)) throw new TypeError("Availability unavailable");
  const seen = new Set<string>();
  return response.data.DT.map((value: unknown) => {
    if (!value || typeof value !== "object") throw new TypeError("Invalid availability");
    const row = value as Record<string, unknown>;
    const variantId = parseV2EntityId(row.variantId);
    if (!variantId || seen.has(variantId) || typeof row.available !== "number" || !Number.isSafeInteger(row.available) || row.available < 0) {
      throw new TypeError("Invalid availability");
    }
    seen.add(variantId);
    return { variantId, available: row.available };
  });
};

const parseProductVariants = (value: unknown, productId: string): ProductVariant[] => {
  if (!Array.isArray(value)) throw new TypeError("Invalid catalog variants response");
  return value.map((entry) => {
    if (!entry || typeof entry !== "object") throw new TypeError("Invalid catalog variant");
    const variant = entry as Record<string, unknown>;
    const id = parseV2EntityId(variant.id);
    const parsedProductId = parseV2EntityId(variant.productId);
    const sizeId = parseV2EntityId(variant.sizeId);
    const sizeName = typeof variant.sizeName === "string" && variant.sizeName.trim() ? variant.sizeName : null;
    if (!id || parsedProductId !== productId || !sizeId || !sizeName) {
      throw new TypeError("Invalid catalog variant");
    }
    return { id, productId: parsedProductId, sizeId, sizeName };
  });
};

const loadProductVariants = async (productId: string): Promise<ProductVariant[]> => {
  const response = await axios.get<ApiEnvelope<unknown>>(`/product/${productId}/variants`);
  if (+response.data.EC !== 0) throw new TypeError("Catalog variants unavailable");
  return parseProductVariants(response.data.DT, productId);
};

const toProductDto = async (value: unknown, includeVariants = true): Promise<ProductDto> => {
  const product = parseV2CatalogProduct(value);
  if (!product) throw new TypeError("Invalid catalog product response");
  const variants = includeVariants ? await loadProductVariants(product.id) : [];
  return {
    id: product.id,
    categoryId: product.categoryId,
    name: product.name,
    description: product.description,
    price: product.basePrice,
    images: JSON.stringify(product.images),
    sizes: variants.map((variant) => ({ id: variant.sizeId, name: variant.sizeName, variantId: variant.id })),
  };
};

const getProducts = async (signal?: AbortSignal) => {
  const response = await loadCatalogDirectory("/product/read", value => {
    const product = parseV2CatalogProduct(value);
    if (!product) throw new TypeError("Invalid catalog product response");
    return product;
  }, signal);
  const products = await Promise.all(response.data.DT.map(value => toProductDto(value, false)));
  return { ...response, data: { ...response.data, DT: products } };
};

const getProductById = async (idProduct: EntityId) => {
  const response = await axios.get<ApiEnvelope<unknown>>(`/product/${idProduct}`);
  if (+response.data.EC !== 0) throw new TypeError("Catalog product unavailable");
  const product = await toProductDto(response.data.DT);
  return { ...response, data: { ...response.data, DT: product } };
};

export type ProductCategoryOption = { id: string; name: string; parentId?: string | null };

/** Every category of the shop. */
export const getProductCategories = async (signal?: AbortSignal): Promise<ProductCategoryOption[]> => {
  const response = await loadCatalogDirectory("/category/read", value => {
    if (!value || typeof value !== "object") throw new TypeError("Invalid catalog category response");
    const row = value as Record<string, unknown>;
    const id = parseV2EntityId(row.id);
    const parentId = row.parentId === null || row.parentId === undefined ? null : parseV2EntityId(row.parentId);
    if (!id || (row.parentId != null && !parentId) || typeof row.name !== "string" || !row.name.trim() || row.name.length > 255) {
      throw new TypeError("Invalid catalog category response");
    }
    return { id, name: row.name.trim(), parentId };
  }, signal);
  const parents = new Map<string, string | null>(response.data.DT.map(category => [category.id, category.parentId]));
  const checked = new Set<string>();
  for (const category of response.data.DT) {
    const path = new Set<string>();
    let cursor: string | null | undefined = category.id;
    while (cursor && parents.has(cursor) && !checked.has(cursor)) {
      if (path.has(cursor)) throw new TypeError("Cây danh mục không hợp lệ. Vui lòng tải lại.");
      path.add(cursor);
      cursor = parents.get(cursor);
    }
    path.forEach(id => checked.add(id));
  }
  return response.data.DT;
};

const getRecommendProducts = (productId: EntityId) => {
  return axios.get<ApiEnvelope<RecommendationProductDto[]>>(`/product/recommend/${productId}`);
};

const getRecommendProductsForUser = () => {
  return axios.get<ApiEnvelope<RecommendationProductDto[]>>("/recommend-product", {
    params: { num: 10 },
  });
};

export {
  getProducts,
  getProductById,
  getRecommendProducts,
  getRecommendProductsForUser,
};
