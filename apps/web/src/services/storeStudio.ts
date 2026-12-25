import { isAxiosError } from "axios";
import { backOffice, shopKey } from "../config/shop";
import { customerApi } from "../middlewares/axiosConfig";
import { parseV2BackofficeSession, parseV2OwnProfile } from "./identity-v2.contract";
import type { StorefrontPage } from "./storefrontPage";

export const storeStudioEnabled = import.meta.env.VITE_STORE_STUDIO_ENABLED === "true";
/** Whether descriptions go to the AI service. Without it the samples on the device answer. */
export const storeAssistantEnabled = import.meta.env.VITE_STORE_ASSISTANT_ENABLED === "true";
export const layouts = { hero: "Tiêu đề lớn", categories: "Danh mục nổi bật", list: "Danh sách gọn" };
export const palettes = { cream: "Kem", rose: "Hồng đất", green: "Xanh lá", blue: "Xanh biển" };
/** The three things the design assistant talks about. The server turns an arrangement into blocks. */
export type DesignChoice = {
  headline: string;
  layout: keyof typeof layouts;
  palette: keyof typeof palettes;
};
export type Industry = { code: string; label: string; categories: string[] };
export type StoreInput = { name: string; slug: string; industryCode: string };
/** Contract: specs/024-store-assistant/contracts/store-assistant-http.md. */
export type IntakeAnswer =
  | { outcome: "suggestion"; industryCode: string; name: string | null; reason: string }
  | { outcome: "question"; question: string; choices: { label: string; industryCode: string }[] };
type Store = StoreInput & { storeId: string; status: "active" | "suspended" };
/** A shop the account owns or works in. `role` is STORE_OWNER or the code of a staff role. */
export type MyStore = Store & { role: string };
type Receipt = { storeId: string; draftRevisionId: string; version: string };
type Coded = { code: string; label: string };
export type TodoItem = { code: string; path: (string | number)[] };
/** Contract: specs/022-publish-shop/contracts/storefront-http.md. */
export type StoreDraft = Store & Receipt & {
  liveRevisionId: string | null; config: StorefrontPage; arrangements: Record<keyof typeof layouts, StorefrontPage>;
  categories: string[]; fields: Coded[]; kinds: Coded[]; todo: TodoItem[];
  history: { revisionId: string; source: string; createdAt: string }[];
};

type Result<T> = { data: T };
const command = (key: string, signal: AbortSignal) => ({ signal, headers: { "Idempotency-Key": key } });
const resource = (id: string) => `/stores/${encodeURIComponent(id)}/storefront`;
type Changed = { storeId: string; version: string };
const ofShop = (id: string, { data }: { data: Result<Changed> }): void => {
  if (data.data.storeId !== id) throw new Error("Store scope mismatch");
};
const readStores = async (signal: AbortSignal) => (await customerApi.get<Result<MyStore[]>>("/me/stores", { signal })).data.data;
export const storeStudio = {
  stores: readStores,
  async home(signal: AbortSignal) {
    const [stores, industries] = await Promise.all([readStores(signal), customerApi.get<Result<Industry[]>>("/industries", { signal })]);
    return { stores, industries: industries.data.data };
  },
  /**
   * Signs this browser tab in to the back office of a shop with the session of the list, and returns its address.
   * The shop itself confirms the role first. The token stays the same, so nothing lasts longer than that session.
   */
  async enter(store: Pick<MyStore, "storeId" | "slug">, signal: AbortSignal) {
    const token = sessionStorage.getItem(shopKey("token"));
    // Named here and not by the client, so a shop that refuses does not end the session of the list.
    const { data } = await customerApi.get<{ DT?: unknown }>(`/stores/${encodeURIComponent(store.storeId)}/profile`,
      { signal, headers: { Authorization: `Bearer ${token}` } });
    const profile = parseV2OwnProfile(data.DT);
    // The same choice as the back-office sign-in makes.
    const grant = profile?.roles.find(({ roleCode }) => roleCode === "STORE_OWNER") ?? profile?.roles.find(({ roleCode }) => roleCode !== "CUSTOMER");
    const session = parseV2BackofficeSession({ token, accountId: profile?.accountId, adminId: profile?.accountId, employeeId: profile?.employeeId,
      role: grant?.roleCode, roleGrants: profile?.roles });
    if (!token || !session || (grant?.scope.type === "store" && grant.scope.storeId !== store.storeId)) throw new TypeError("Store scope mismatch");
    if (sessionStorage.getItem(shopKey("token")) !== token) throw new Error("Session changed");
    const { path, key } = backOffice(store);
    sessionStorage.setItem(key("adminInfo"), JSON.stringify(session));
    sessionStorage.setItem(key("adminToken"), token);
    return path;
  },
  /** Another shop is another page load. */
  visit(path: string) { window.location.assign(path); },
  async intake(description: string, signal: AbortSignal) {
    // The model may take longer than any other request.
    return (await customerApi.post<Result<IntakeAnswer>>("/store-intake", { description }, { signal, timeout: 45_000 })).data.data;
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
  async save(id: string, body: { config: StorefrontPage; expectedVersion: string }, key: string, signal: AbortSignal) {
    ofShop(id, await customerApi.put<Result<Changed>>(resource(id) + "/draft", body, command(key, signal)));
  },
  async publish(id: string, body: { expectedVersion: string; revisionId: string }, key: string, signal: AbortSignal) {
    ofShop(id, await customerApi.post<Result<Changed>>(resource(id) + "/publish", body, command(key, signal)));
  },
  async unpublish(id: string, body: { expectedVersion: string }, key: string, signal: AbortSignal) {
    ofShop(id, await customerApi.post<Result<Changed>>(resource(id) + "/unpublish", body, command(key, signal)));
  },
  /** Copies a saved page into a new draft. Customers see it only after it is published. */
  async restore(id: string, body: { expectedVersion: string; revisionId: string }, key: string, signal: AbortSignal) {
    ofShop(id, await customerApi.post<Result<Changed>>(resource(id) + "/restore", body, command(key, signal)));
  },
};

const messages: Record<string, string> = {
  SLUG_TAKEN: "Địa chỉ này đã được sử dụng. Hãy chọn địa chỉ khác.",
  SOLUTION_UNAVAILABLE: "Giải pháp này tạm ngừng nhận cửa hàng mới. Hãy chọn giải pháp khác.",
  UNSUPPORTED_INDUSTRY: "HappyShop chưa hỗ trợ mặt hàng này. Hãy sửa mô tả hoặc chọn một trong bốn giải pháp.",
  RATE_LIMITED: "Bạn đã hết lượt hỏi trợ lý trong giờ này.",
  INVALID_INPUT: "Kiểm tra lại nội dung và thử lại.",
  STORE_NOT_FOUND: "Không tìm thấy cửa hàng trong tài khoản này.",
  STORE_SUSPENDED: "Cửa hàng đang tạm ngưng.",
  VERIFIED_ACCOUNT_REQUIRED: "Cần xác minh tài khoản để lưu cửa hàng.",
  STALE_DRAFT: "Bản nháp đã thay đổi ở nơi khác. Hãy lưu lại nội dung cần giữ rồi tải bản mới nhất.",
  NOT_READY: "Cửa hàng chưa đủ điều kiện để mở bán. Hãy xem các việc cần làm.",
  REVISION_NOT_FOUND: "Không tìm thấy bản đã lưu này.",
  OWN_PAGE: "HappyShop dùng trang riêng nên không mở bán trang này.",
  IDEMPOTENCY_CONFLICT: "Yêu cầu lưu đã thay đổi. Hãy tải lại trước khi tiếp tục.",
};
/** What a person reads about one refusal. */
export const studioProblem = (code?: string, details: TodoItem[] = []) =>
  ({ code, details, message: (code && messages[code]) || "Không thể kết nối Studio. Hãy thử lại." });
export function studioError(error: unknown) {
  const problem = isAxiosError<{ error?: { code?: string; details?: unknown } }>(error) ? error.response?.data?.error : undefined;
  return studioProblem(problem?.code, Array.isArray(problem?.details) ? problem.details as TodoItem[] : []);
}
