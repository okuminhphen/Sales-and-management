import axios from "../middlewares/axiosConfig";
import type { RecommendationProductDto } from "../types/catalog";
import type { ApiEnvelope, EntityId } from "../types/http";
import { parseV2EntityId } from "./database-v2.contract";
import { loadCatalogDirectory } from "./catalogDirectory";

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

export type ProductCategoryOption = { id: string; name: string; parentId?: string | null };

/** Every category of the shop. */
export const getProductCategories = async (signal?: AbortSignal, shop = ""): Promise<ProductCategoryOption[]> => {
  const response = await loadCatalogDirectory(`${shop}/category/read`, value => {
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
  getRecommendProducts,
  getRecommendProductsForUser,
};
