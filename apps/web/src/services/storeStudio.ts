import { renewable, sameLogin, tokenAge } from "../config/session";
import { renewSession } from "../middlewares/sessionRenewal";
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
export type PagePart = "palette" | "fontPair" | "home" | "listing" | "detail";
export type DesignCandidate = {
  candidateId: string; runId: string; parentId: string | null; title: string; recommended: boolean; reason: string;
  tradeoff: string | null; changed: PagePart[]; config: StorefrontPage;
};
export type DesignRun = {
  runId: string; kind: "options" | "refine"; status: "queued" | "running" | "succeeded" | "failed" | "cancelled";
  errorCode: string | null; question: string | null;
};
export type DesignSession = {
  sessionId: string; status: "open" | "applied" | "discarded"; baseVersion: string; expiresAt: string; runsLeft: number;
  run: DesignRun | null; candidates: DesignCandidate[];
};
export type DesignRequest = { kind: "options"; description: string } | { kind: "refine"; candidateId: string; instruction: string; locked: PagePart[] };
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
export type ShopPhoto = { id: string; url: string };
export const storeStudio = {
  async photos(id: string, signal: AbortSignal) {
    return (await customerApi.get<Result<ShopPhoto[]>>(resource(id) + "/assets", { signal })).data.data;
  },
  async deletePhoto(id: string, assetId: string) {
    await customerApi.delete(resource(id) + "/assets/" + encodeURIComponent(assetId));
  },
  async uploadPhoto(id: string, file: File, key: string, signal: AbortSignal) {
    const body = new FormData();
    body.append("image", file);
    const result = await customerApi.post<Result<ShopPhoto>>(resource(id) + "/assets", body, {
      ...command(key, signal), timeout: 45_000,
    });
    return result.data.data;
  },
  stores: readStores,
  async home(signal: AbortSignal) {
    const [stores, industries] = await Promise.all([readStores(signal), customerApi.get<Result<Industry[]>>("/industries", { signal })]);
    return { stores, industries: industries.data.data };
  },
  /**
   * Signs this browser tab in to the back office of a shop with the session of the list, and returns its address.
   * The shop itself confirms the role first. The list and back office share one login deadline.
   */
  async enter(store: Pick<MyStore, "storeId" | "slug">, signal: AbortSignal) {
    const original = sessionStorage.getItem(shopKey("token"));
    if (!original) throw new Error("Session changed");
    // A store refusal must not end the list session. Only the list can renew it.
    const sent = tokenAge(original).due ? await renewSession("customer", original, "early") : original;
    const check = (credential: string) => customerApi.get<{ DT?: unknown }>(`/stores/${encodeURIComponent(store.storeId)}/profile`,
      { signal, headers: { Authorization: `Bearer ${credential}` } });
    const { data } = await check(sent).catch(async error => {
      if (!renewable(sent) || !isAxiosError(error) || error.response?.status !== 401 || signal.aborted) throw error;
      return check(await renewSession("customer", sent, "required"));
    });
    const token = sessionStorage.getItem(shopKey("token"));
    if (!token || !sameLogin(token, original) || signal.aborted) throw new Error("Session changed");
    const profile = parseV2OwnProfile(data.DT);
    // The same choice as the back-office sign-in makes.
    const grant = profile?.roles.find(({ roleCode }) => roleCode === "STORE_OWNER") ?? profile?.roles.find(({ roleCode }) => roleCode !== "CUSTOMER");
    const session = parseV2BackofficeSession({ token, accountId: profile?.accountId, adminId: profile?.accountId, employeeId: profile?.employeeId,
      role: grant?.roleCode, roleGrants: profile?.roles });
    if (!session || (grant?.scope.type === "store" && grant.scope.storeId !== store.storeId)) throw new TypeError("Store scope mismatch");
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

const sessions = (id: string, rest = "") => `/stores/${encodeURIComponent(id)}/design-sessions${rest}`;
const one = (sessionId: string, rest = "") => `/${encodeURIComponent(sessionId)}${rest}`;
/** Pages the assistant proposes for one shop. Only `apply` changes the draft, and nothing here changes what customers see. */
export const designs = {
  /** The session that was left open last, or null. */
  async latest(id: string, signal: AbortSignal) {
    return (await customerApi.get<Result<DesignSession | null>>(sessions(id), { signal })).data.data;
  },
  async read(id: string, sessionId: string, signal: AbortSignal) {
    return (await customerApi.get<Result<DesignSession>>(sessions(id, one(sessionId)), { signal })).data.data;
  },
  async open(id: string, body: { expectedVersion: string; description: string }, key: string, signal: AbortSignal) {
    return (await customerApi.post<Result<{ sessionId: string }>>(sessions(id), body, command(key, signal))).data.data.sessionId;
  },
  async ask(id: string, sessionId: string, body: DesignRequest, key: string, signal: AbortSignal) {
    return (await customerApi.post<Result<{ sessionId: string }>>(sessions(id, one(sessionId, "/runs")), body, command(key, signal))).data.data.sessionId;
  },
  async cancel(id: string, sessionId: string, runId: string, signal: AbortSignal) {
    return (await customerApi.post<Result<DesignSession>>(sessions(id, one(sessionId, `/runs/${encodeURIComponent(runId)}/cancel`)), {}, { signal })).data.data;
  },
  async discard(id: string, sessionId: string, signal: AbortSignal) {
    await customerApi.post(sessions(id, one(sessionId, "/discard")), {}, { signal });
  },
  async apply(id: string, sessionId: string, body: { expectedVersion: string; candidateId: string }, key: string, signal: AbortSignal) {
    ofShop(id, await customerApi.post<Result<Changed>>(sessions(id, one(sessionId, "/apply")), body, command(key, signal)));
  },
};

const messages: Record<string, string> = {
  PHOTO_LIMIT: "Cửa hàng đã đủ 100 ảnh. Hãy xóa ảnh không dùng rồi tải lại.",
  PHOTO_IN_USE: "Ảnh nằm trong một bản đã lưu hoặc phương án còn dùng được. Cần giữ ảnh để khôi phục trang hoặc áp dụng phương án.",
  PHOTO_DELETED: "Ảnh của lần tải này đã bị xóa. Hãy chọn lại tệp để tải lên.",
  PHOTO_IN_PROGRESS: "Ảnh vẫn đang được tải lên. Hãy đợi một lát rồi thử lại.",
  PHOTO_EXPIRED: "Lần tải đã hết thời gian. Hãy thử lại.",
  PHOTO_TOO_LARGE: "Ảnh quá lớn. Hãy chọn ảnh tối đa 5 MB.",
  INVALID_PHOTO: "Không đọc được ảnh. Hãy chọn tệp JPG, PNG hoặc WebP.",
  MEDIA_UNAVAILABLE: "Chưa tải được ảnh lên. Hãy thử lại.",
  SLUG_TAKEN: "Địa chỉ này đã được sử dụng. Hãy chọn địa chỉ khác.",
  SOLUTION_UNAVAILABLE: "Giải pháp này tạm ngừng nhận cửa hàng mới. Hãy chọn giải pháp khác.",
  UNSUPPORTED_INDUSTRY: "HappyShop chưa hỗ trợ mặt hàng này. Hãy sửa mô tả hoặc chọn một trong bốn giải pháp.",
  RATE_LIMITED: "Bạn đã hết lượt hỏi trợ lý trong giờ này.",
  QUOTA_EXCEEDED: "Cửa hàng đã dùng hết lượt hỏi trợ lý trong 24 giờ qua.",
  RUN_IN_PROGRESS: "Trợ lý đang làm một yêu cầu khác của cửa hàng này. Hãy chờ xong rồi gửi lại.",
  SESSION_CLOSED: "Bộ phương án này đã được dùng hoặc đã bỏ. Hãy xin bộ mới.",
  SESSION_NOT_FOUND: "Bộ phương án này đã hết hạn. Hãy xin bộ mới.",
  CANDIDATE_NOT_FOUND: "Không tìm thấy phương án này. Hãy chọn phương án khác.",
  ASSISTANT_UNAVAILABLE: "Trợ lý chưa trả lời được. Hãy thử lại sau hoặc dùng mẫu có sẵn.",
  TIMEOUT: "Trợ lý làm quá lâu nên đã dừng. Hãy thử lại.",
  INVALID_PROPOSAL: "Trợ lý chưa soạn được trang dùng được. Hãy mô tả cụ thể hơn rồi thử lại.",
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
