import { isAxiosError } from "axios";
import { adminApi } from "../middlewares/axiosConfig";

/** Products as the people who run a shop edit them. Contract: specs/016-product-options/contracts/product-api.md. */
export type ProductStatus = "draft" | "active" | "inactive";
export type ProductChoice = string | number;
export type FormField = { code: string; label: string } & (
  | { type: "text"; max: number }
  | { type: "choice"; choices: Record<string, string> }
  | { type: "number"; unit: string; min: number; max: number; step: number }
  | { type: "sizeGuide" });
export type KindForm = { code: string; label: string; needsAxis: boolean; required: FormField[]; optional: FormField[]; axes: FormField[] };
export type ProductSchema = { profile: string; maxVariants: number; kinds: KindForm[] };

export type SkuStock = { branchId: string; onHand: number; reserved: number; available: number };
export type StoreSku = { id: string; sku: string; priceOverride: string | null; choices: Record<string, ProductChoice>; stock: SkuStock[] };
export type StoreProduct = {
  id: string; version: string; name: string; slug: string; description: string | null; categoryId: string; status: ProductStatus;
  productKind: string | null; basePrice: string; attributes: Record<string, unknown> | null; images: { url: string }[]; optionsLocked: boolean;
  options: { axis: string; label: string; values: ProductChoice[] }[]; variants: StoreSku[]; retired: StoreSku[];
};
export type StoreProductRow = {
  id: string; name: string; status: ProductStatus; productKind: string | null; categoryName: string; image: { url: string } | null;
  minPrice: string; maxPrice: string; variantCount: number; available: number;
};
export type ProductQuery = { page: number; status?: ProductStatus; categoryId?: string; q?: string };
export type ProductPage = { page: number; limit: number; totalItems: number; items: StoreProductRow[] };
export type ProductWrite = {
  name: string; description: string | null; categoryId: string; status: ProductStatus; version?: string; productKind: string; basePrice?: string;
  attributes: Record<string, unknown>; options: { axis: string; values: ProductChoice[] }[];
  variants: { sku: string; choices: Record<string, ProductChoice>; priceOverride?: string }[];
};
export type StockChange = { branchId: string; variantId: string; quantityDelta: number; reason: string };

type Result<T> = { data: T };
const products = "/catalog/products";

export const storeProducts = {
  async schema(categoryId: string, signal?: AbortSignal) {
    return (await adminApi.get<Result<ProductSchema>>("/catalog/schema", { params: { categoryId }, signal })).data.data;
  },
  async list(query: ProductQuery, signal?: AbortSignal) {
    return (await adminApi.get<Result<ProductPage>>(products, { params: { limit: 20, ...query }, signal })).data.data;
  },
  async read(id: string, signal?: AbortSignal) {
    return (await adminApi.get<Result<StoreProduct>>(`${products}/${encodeURIComponent(id)}`, { signal })).data.data;
  },
  /** Creates a product, or replaces the one with this id. */
  async save(body: ProductWrite, id?: string) {
    const result = id
      ? await adminApi.put<Result<StoreProduct>>(`${products}/${encodeURIComponent(id)}`, body)
      : await adminApi.post<Result<StoreProduct>>(products, body);
    return result.data.data;
  },
  /** The new pictures take the place of all current ones. */
  async replaceImages(id: string, files: readonly File[]) {
    const body = new FormData();
    files.forEach((file) => body.append("images", file));
    await adminApi.put(`/product/${encodeURIComponent(id)}/images`, body, { timeout: 60_000 });
  },
  async changeStock(change: StockChange, key: string) {
    return (await adminApi.post<Result<{ balanceAfter: number }>>("/stock-adjustments", change, { headers: { "Idempotency-Key": key } })).data.data;
  },
};

export type ProblemDetail = { path: (string | number)[]; code: string };
const messages: Record<string, string> = {
  INVALID_INPUT: "Một số thông tin chưa đúng. Kiểm tra các ô được đánh dấu.",
  FORBIDDEN: "Tài khoản này không có quyền thực hiện thao tác.",
  CATEGORY_NOT_FOUND: "Danh mục này không còn. Hãy chọn danh mục khác.",
  PRODUCT_NOT_FOUND: "Không tìm thấy sản phẩm này trong cửa hàng.",
  VERSION_CONFLICT: "Sản phẩm đã được sửa ở nơi khác sau khi bạn mở. Nội dung bạn đang nhập chưa được lưu.",
  SKU_TAKEN: "Có mã SKU đã dùng cho sản phẩm khác.",
  SLUG_TAKEN: "Đã có sản phẩm dùng địa chỉ này. Thử lại hoặc đổi tên.",
  OPTIONS_LOCKED: "Sản phẩm đã có tồn hoặc đơn nên không đổi được bộ lựa chọn.",
  ALREADY_PUBLISHED: "Sản phẩm đã từng mở bán nên không về nháp được. Hãy chọn ngừng bán.",
  STOCK_TARGET_NOT_FOUND: "Không tìm thấy SKU hoặc chi nhánh này trong cửa hàng.",
  INSUFFICIENT_STOCK: "Số giảm lớn hơn số có thể bán.",
  IDEMPOTENCY_CONFLICT: "Lần nhập này đã đổi nội dung. Đóng hộp thoại rồi thử lại.",
};

/** What went wrong, in words, and where. `sure` is false when the server may still have done the work. */
export const productProblem = (error: unknown): { code?: string; message: string; details: ProblemDetail[]; sure: boolean } => {
  const response = isAxiosError<{ error?: { code?: string; details?: ProblemDetail[] } }>(error) ? error.response : undefined;
  const code = response?.data?.error?.code;
  return {
    code, details: response?.data?.error?.details ?? [], sure: response !== undefined && response.status < 500,
    message: (code && messages[code]) || "Không kết nối được máy chủ. Hãy thử lại.",
  };
};
