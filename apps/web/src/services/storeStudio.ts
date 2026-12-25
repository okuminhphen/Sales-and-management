import { isAxiosError } from "axios";
import { customerApi } from "../middlewares/axiosConfig";

export const storeStudioEnabled = import.meta.env.VITE_STORE_STUDIO_ENABLED === "true";
export const layouts = { hero: "Tiêu đề lớn", categories: "Danh mục nổi bật", list: "Danh sách gọn" };
export const palettes = { cream: "Kem", rose: "Hồng đất", green: "Xanh lá", blue: "Xanh biển" };
export type DraftConfig = {
  schemaVersion: 1;
  headline: string;
  layout: keyof typeof layouts;
  palette: keyof typeof palettes;
};
export type Industry = { code: string; label: string; categories: string[] };
export type StoreInput = { name: string; slug: string; industryCode: string };
type Store = StoreInput & { storeId: string; status: "active" | "suspended" };
/** A shop the account owns or works in. `role` is STORE_OWNER or the code of a staff role. */
export type MyStore = Store & { role: string };
type Receipt = { storeId: string; draftRevisionId: string; version: string };
export type StoreDraft = Store & Receipt & { config: DraftConfig; categories: string[] };

type Result<T> = { data: T };
const command = (key: string, signal: AbortSignal) => ({ signal, headers: { "Idempotency-Key": key } });
const resource = (id: string) => `/stores/${encodeURIComponent(id)}/storefront`;
export const storeStudio = {
  async home(signal: AbortSignal) {
    const [stores, industries] = await Promise.all([
      customerApi.get<Result<MyStore[]>>("/me/stores", { signal }),
      customerApi.get<Result<Industry[]>>("/industries", { signal }),
    ]);
    return { stores: stores.data.data, industries: industries.data.data };
  },
  async create(input: StoreInput, key: string, signal: AbortSignal) {
    const result = await customerApi.post<Result<Receipt & { slug: string }>>("/stores", input, command(key, signal));
    return result.data.data;
  },
  async read(id: string, signal: AbortSignal) {
    const result = await customerApi.get<Result<StoreDraft>>(resource(id), { signal });
    if (result.data.data.storeId !== id) throw new Error("Store scope mismatch");
    return result.data.data;
  },
  async save(id: string, body: { config: DraftConfig; expectedVersion: string }, key: string, signal: AbortSignal) {
    const result = await customerApi.put<Result<Receipt>>(resource(id) + "/draft", body, command(key, signal));
    if (result.data.data.storeId !== id) throw new Error("Store scope mismatch");
    return result.data.data;
  },
};

const messages: Record<string, string> = {
  SLUG_TAKEN: "Địa chỉ này đã được sử dụng. Hãy chọn địa chỉ khác.",
  INVALID_STUDIO_INPUT: "Kiểm tra lại nội dung và địa chỉ. Một số địa chỉ được dành riêng cho hệ thống.",
  STORE_NOT_FOUND: "Không tìm thấy cửa hàng trong tài khoản này.",
  STORE_SUSPENDED: "Cửa hàng đang tạm ngưng.",
  VERIFIED_ACCOUNT_REQUIRED: "Cần xác minh tài khoản để lưu cửa hàng.",
  STALE_DRAFT: "Bản nháp đã thay đổi ở nơi khác. Hãy lưu lại nội dung cần giữ rồi tải bản mới nhất.",
  IDEMPOTENCY_CONFLICT: "Yêu cầu lưu đã thay đổi. Hãy tải lại trước khi tiếp tục.",
};
export function studioError(error: unknown) {
  const code = isAxiosError<{ error?: { code?: string } }>(error) ? error.response?.data?.error?.code : undefined;
  return { code, message: (code && messages[code]) || "Không thể kết nối Studio. Hãy thử lại." };
}
