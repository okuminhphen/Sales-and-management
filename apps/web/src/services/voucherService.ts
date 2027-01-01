import { isAxiosError, type AxiosResponse } from "axios";

import { adminApi } from "../middlewares/axiosConfig";

export type VoucherDiscountType = "percent" | "fixed";
export type VoucherStatus = "active" | "inactive";
export type VoucherState = "scheduled" | "running" | "paused" | "used_up" | "ended";

export type Voucher = {
  id: string;
  code: string;
  description: string | null;
  discountType: VoucherDiscountType;
  discountValue: string;
  minOrderAmount: string;
  maxDiscountAmount: string | null;
  usageLimit: number | null;
  perCustomerLimit: number | null;
  usedCount: number;
  startsAt: string;
  endsAt: string;
  status: VoucherStatus;
  state: VoucherState;
  updatedAt: string;
};

export type VoucherInput = Pick<
  Voucher,
  | "code"
  | "description"
  | "discountType"
  | "discountValue"
  | "minOrderAmount"
  | "maxDiscountAmount"
  | "usageLimit"
  | "perCustomerLimit"
  | "startsAt"
  | "endsAt"
>;

export type VoucherUpdateInput = Omit<VoucherInput, "code"> & { updatedAt: string };
export type VoucherStatusInput = { status: VoucherStatus; updatedAt: string };
export type VoucherQuery = { page: number; limit?: number; q?: string; state?: VoucherState | "" };
export type VoucherPagination = { page: number; limit: number; total: number; totalPages: number };
export type VoucherListData = { vouchers: Voucher[]; pagination: VoucherPagination };

const DISCOUNT_TYPES: readonly VoucherDiscountType[] = ["percent", "fixed"];
const STATUSES: readonly VoucherStatus[] = ["active", "inactive"];
const STATES: readonly VoucherState[] = ["scheduled", "running", "paused", "used_up", "ended"];

const isNonNegativeInt = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

export const isVoucher = (value: unknown): value is Voucher => {
  if (typeof value !== "object" || value === null) return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.id === "string" &&
    typeof item.code === "string" &&
    (item.description === null || typeof item.description === "string") &&
    DISCOUNT_TYPES.includes(item.discountType as VoucherDiscountType) &&
    typeof item.discountValue === "string" &&
    typeof item.minOrderAmount === "string" &&
    (item.maxDiscountAmount === null || typeof item.maxDiscountAmount === "string") &&
    (item.usageLimit === null || isNonNegativeInt(item.usageLimit)) &&
    (item.perCustomerLimit === null || isNonNegativeInt(item.perCustomerLimit)) &&
    isNonNegativeInt(item.usedCount) &&
    typeof item.startsAt === "string" &&
    typeof item.endsAt === "string" &&
    STATUSES.includes(item.status as VoucherStatus) &&
    STATES.includes(item.state as VoucherState) &&
    typeof item.updatedAt === "string"
  );
};

const isPagination = (value: unknown): value is VoucherPagination => {
  if (typeof value !== "object" || value === null) return false;
  const item = value as Record<string, unknown>;
  return (
    isNonNegativeInt(item.page) && item.page >= 1 &&
    isNonNegativeInt(item.limit) && item.limit >= 1 &&
    isNonNegativeInt(item.total) &&
    isNonNegativeInt(item.totalPages)
  );
};

const readData = ({ data }: AxiosResponse<{ data?: unknown }>): unknown => {
  if (!data || typeof data !== "object" || data.data === undefined) {
    throw new TypeError("Invalid voucher response");
  }
  return data.data;
};

const readVoucher = (response: AxiosResponse<{ data?: unknown }>): Voucher => {
  const item = readData(response);
  if (!isVoucher(item)) throw new TypeError("Invalid voucher item");
  return item;
};

const readVoucherList = (response: AxiosResponse<{ data?: unknown }>): VoucherListData => {
  const payload = readData(response);
  if (typeof payload !== "object" || payload === null) throw new TypeError("Invalid voucher list");
  const { vouchers, pagination } = payload as Record<string, unknown>;
  if (!Array.isArray(vouchers) || !vouchers.every(isVoucher) || !isPagination(pagination)) {
    throw new TypeError("Invalid voucher list payload");
  }
  return { vouchers, pagination };
};

export const listVouchers = async (query: VoucherQuery, signal?: AbortSignal): Promise<VoucherListData> => {
  const params = {
    page: query.page,
    limit: query.limit ?? 20,
    q: query.q?.trim() ?? "",
    state: query.state ?? "",
  };
  return readVoucherList(await adminApi.get<{ data?: unknown }>("/vouchers", { params, signal }));
};

export const createVoucher = async (input: VoucherInput): Promise<Voucher> =>
  readVoucher(await adminApi.post<{ data?: unknown }>("/vouchers", input));

export const updateVoucher = async (id: string, input: VoucherUpdateInput): Promise<Voucher> =>
  readVoucher(await adminApi.put<{ data?: unknown }>(`/vouchers/${encodeURIComponent(id)}`, input));

export const updateVoucherStatus = async (id: string, input: VoucherStatusInput): Promise<Voucher> =>
  readVoucher(await adminApi.put<{ data?: unknown }>(`/vouchers/${encodeURIComponent(id)}/status`, input));

const VOUCHER_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  VOUCHER_CODE_EXISTS: "Mã giảm giá đã tồn tại. Vui lòng chọn mã khác.",
  VOUCHER_CHANGED: "Mã giảm giá vừa được người khác sửa. Danh sách đã được tải lại.",
  VOUCHER_LIMIT_BELOW_USED: "Giới hạn lượt dùng không được thấp hơn số lượt đã dùng.",
  VOUCHER_NOT_FOUND: "Không tìm thấy mã giảm giá.",
  INVALID_INPUT: "Thông tin mã giảm giá chưa hợp lệ. Vui lòng kiểm tra lại.",
  FORBIDDEN: "Bạn không có quyền thực hiện thao tác này.",
  RATE_LIMITED: "Bạn đã gửi quá nhiều yêu cầu. Vui lòng thử lại sau.",
};

export const voucherProblem = (
  error: unknown,
  fallback: string,
): { code?: string; status?: number; message: string } => {
  const response = isAxiosError<{ error?: { code?: string } }>(error) ? error.response : undefined;
  const code = typeof response?.data?.error?.code === "string" ? response.data.error.code : undefined;
  const status = response?.status;
  if (code && Object.hasOwn(VOUCHER_ERROR_MESSAGES, code)) {
    return { code, status, message: VOUCHER_ERROR_MESSAGES[code] };
  }
  if (status === 401) return { code, status, message: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại." };
  if (status === 403) return { code, status, message: "Bạn không có quyền thực hiện thao tác này." };
  if (status === 404) return { code, status, message: "Không tìm thấy mã giảm giá." };
  if (status === 409) return { code, status, message: "Dữ liệu mã giảm giá đã thay đổi. Vui lòng tải lại và kiểm tra." };
  if (status === 429) return { code, status, message: "Bạn đã gửi quá nhiều yêu cầu. Vui lòng thử lại sau." };
  if (status && status >= 500) return { code, status, message: "Dịch vụ tạm thời không khả dụng. Vui lòng thử lại sau." };
  return { code, status, message: fallback };
};
