import { shopKey } from "../config/shop";
import axios from "../middlewares/axiosConfig";
import type { ProductDto, RecommendationProductDto } from "../types/catalog";
import type { ApiEnvelope, EntityId } from "../types/http";
import { parseV2CatalogProduct } from "./catalog-v2.contract";
import { parseV2EntityId } from "./database-v2.contract";
import { loadCatalogDirectory } from "./catalogDirectory";
import { CatalogMutationError } from "./catalogMutationError";

const catalogRecoveryKey = shopKey("catalog-create-recovery");
const issuingCatalogSession = () => {
  const token = sessionStorage.getItem(shopKey("adminToken"));
  return () => {
    if (sessionStorage.getItem(shopKey("adminToken")) !== token) throw new CatalogMutationError("Phiên quản trị đã thay đổi. Kiểm tra lại sản phẩm trước khi tiếp tục.");
  };
};
const clearRecoveredProduct = (productId: string) => {
  const stored = sessionStorage.getItem(catalogRecoveryKey);
  if (!stored) return;
  try { if ((JSON.parse(stored) as { productId?: string }).productId === productId) sessionStorage.removeItem(catalogRecoveryKey); }
  catch { /* An invalid marker must be inspected, never silently retried. */ }
};

type ProductMutationResult = { id: string };
type SelectedSize = { sizeId: string | number };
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

const requiredText = (data: FormData, key: string): string => {
  const value = data.get(key);
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`Missing product field: ${key}`);
  }
  return value;
};

const selectedSizes = (data: FormData): SelectedSize[] => {
  const value = data.get("sizes");
  if (typeof value !== "string") return [];
  const parsed: unknown = JSON.parse(value);
  if (!Array.isArray(parsed)) throw new TypeError("Invalid product sizes");
  return parsed.map((entry) => {
    if (!entry || typeof entry !== "object" || !("sizeId" in entry)) {
      throw new TypeError("Invalid product size");
    }
    const sizeId = (entry as { sizeId: unknown }).sizeId;
    if (!(typeof sizeId === "string" || typeof sizeId === "number")) {
      throw new TypeError("Invalid product size ID");
    }
    return { sizeId };
  });
};

const productMetadata = (data: FormData) => ({
  name: requiredText(data, "name"),
  price: requiredText(data, "price"),
  categoryId: requiredText(data, "categoryId"),
  description: typeof data.get("description") === "string"
    ? data.get("description") as string
    : null,
});

const productImages = (data: FormData): File[] =>
  data.getAll("images").filter((value): value is File => value instanceof File);

const variantSku = (productId: string, sizeId: string | number): string =>
  `HAPPY-${productId}-${String(sizeId)}`;

const syncVariants = async (productId: string, sizes: SelectedSize[], checkSession: () => void): Promise<void> => {
  checkSession();
  const current = await axios.get<ApiEnvelope<Array<{ id: string; sizeId: string }>>>(
    `/product/${productId}/variants`,
  );
  checkSession();
  const desired = new Set(sizes.map(({ sizeId }) => String(sizeId)));
  const existing = new Map(current.data.DT.map((variant) => [variant.sizeId, variant.id]));
  const operations = await Promise.allSettled([
    ...sizes.filter(({ sizeId }) => !existing.has(String(sizeId))).map(({ sizeId }) =>
      axios.post(`/product/${productId}/variants`, {
        sizeId: String(sizeId),
        sku: variantSku(productId, sizeId),
        status: "active",
      })),
    ...current.data.DT.filter(({ sizeId }) => !desired.has(sizeId)).map(({ id }) =>
      axios.delete(`/product/${productId}/variants/${id}`)),
  ]);
  const failure = operations.find((result): result is PromiseRejectedResult => result.status === "rejected");
  if (failure) throw failure.reason;
};

const replaceImages = async (productId: string, images: File[]): Promise<void> => {
  if (images.length === 0) return;
  const media = new FormData();
  images.forEach((image) => media.append("images", image));
  await axios.put(`/product/${productId}/images`, media, {
    headers: { "Content-Type": "multipart/form-data" },
  });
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

const deleteProduct = (productId: EntityId) => {
  return axios.delete<ApiEnvelope<null>>("/product/delete", { data: { id: productId } });
};

const updateProductAPI = (id: EntityId, formData: FormData) => {
  const productId = String(id);
  const checkSession = issuingCatalogSession();
  return axios.put<ApiEnvelope<ProductMutationResult>>(
    `/product/update/${productId}`,
    productMetadata(formData),
  ).then(async (response) => {
    if (Number(response.data.EC) !== 0) throw new Error("Product metadata rejected");
    try {
      await syncVariants(productId, selectedSizes(formData), checkSession);
      checkSession();
      await replaceImages(productId, productImages(formData));
      clearRecoveredProduct(productId);
      return response;
    } catch { throw new CatalogMutationError(`Sản phẩm #${productId} đã lưu thông tin nhưng chưa hoàn tất kích thước hoặc ảnh. Hãy tải lại sản phẩm và sửa tiếp; không tạo sản phẩm mới.`); }
  });
};

const fetchCategory = () => {
  return axios.get("/category/read");
};

export type ProductCategoryOption = { id: string; name: string; parentId?: string | null };

/** Complete directory for storefront filters; legacy fetchCategory keeps its envelope contract. */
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

const createNewProduct = async (formData: FormData) => {
  const checkSession = issuingCatalogSession();
  const existing = sessionStorage.getItem(catalogRecoveryKey);
  if (existing) {
    let retained = "";
    try { const id: unknown = (JSON.parse(existing) as { productId?: unknown }).productId; if (parseV2EntityId(id)) retained = ` #${id as string}`; } catch { /* Keep unresolved result. */ }
    throw new CatalogMutationError(`Lần tạo sản phẩm${retained} trước chưa hoàn tất hoặc chưa rõ kết quả. Kiểm tra danh sách và sửa sản phẩm đã lưu trước khi tạo thêm để tránh trùng.`);
  }
  const metadata = productMetadata(formData);
  sessionStorage.setItem(catalogRecoveryKey, JSON.stringify({ productId: null }));
  let response;
  try {
    response = await axios.post<ApiEnvelope<ProductMutationResult>>("/product/create", { ...metadata, status: "active" });
    if (Number(response.data.EC) !== 0) { sessionStorage.removeItem(catalogRecoveryKey); throw new Error("Product create rejected"); }
  } catch (error) {
    const status = (error as { response?: { status?: number } })?.response?.status;
    if (status && status >= 400 && status < 500) { sessionStorage.removeItem(catalogRecoveryKey); throw error; }
    if (!sessionStorage.getItem(catalogRecoveryKey)) throw error;
    throw new CatalogMutationError("Chưa xác nhận được kết quả tạo sản phẩm. Kiểm tra danh sách trước khi tạo lại để tránh trùng.");
  }
    const productId = response.data.DT.id;
    sessionStorage.setItem(catalogRecoveryKey, JSON.stringify({ productId }));
    try {
      await syncVariants(productId, selectedSizes(formData), checkSession);
      checkSession();
      await replaceImages(productId, productImages(formData));
      sessionStorage.removeItem(catalogRecoveryKey);
      return response;
    } catch {
      try {
        checkSession();
        const rolledBack = await axios.delete("/product/delete", { data: { id: productId } });
        if (Number(rolledBack.data.EC) !== 0) throw new Error("Rollback not acknowledged");
        sessionStorage.removeItem(catalogRecoveryKey);
      } catch { throw new CatalogMutationError(`Sản phẩm #${productId} đã được tạo nhưng chưa hoàn tất kích thước/ảnh và chưa xác nhận được việc thu hồi. Hãy tải lại danh sách và sửa sản phẩm #${productId}; chưa tạo lại để tránh trùng.`); }
      throw new CatalogMutationError(`Tạo sản phẩm #${productId} chưa hoàn tất kích thước hoặc ảnh. Máy chủ đã xác nhận thu hồi sản phẩm vừa tạo; bạn có thể sửa dữ liệu và thử lại.`);
    }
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
  createNewProduct,
  getProducts,
  fetchCategory,
  deleteProduct,
  updateProductAPI,
  getProductById,
  getRecommendProducts,
  getRecommendProductsForUser,
};
