import { adminApi as axios } from "../middlewares/axiosConfig";
import type { ApiEnvelope, EntityId } from "../types/http";
import type {
  CreateStockRequestInput,
  StockRequestDto,
  UpdateStockRequestInput,
} from "../types/inventory";
import { parseV2EntityId } from "./database-v2.contract";
import { loadAllPages } from "./pagination";
import { stockRequestAccount, retainStockRequestAttempt, resolveStockRequestAttempt, StockRequestRecoveryError } from "./stockRequestRecovery";

const assertStockRequestIds = (data: CreateStockRequestInput | UpdateStockRequestInput): void => {
  if (("fromBranchId" in data && !parseV2EntityId(data.fromBranchId)) || !parseV2EntityId(data.toBranchId) ||
      data.items.some((item) => !parseV2EntityId(item.productVariantId))) {
    throw new TypeError("Invalid stock request ID");
  }
};

/* ======================================================
   ADMIN CHI NHÁNH
====================================================== */

/**
 * Lấy danh sách stock request của chi nhánh hiện tại
 */
const getMyStockRequests = (branchId: EntityId) => {
  return loadAllPages((page, limit) => axios.get<ApiEnvelope<StockRequestDto[]>>(`/stock-requests/my/${branchId}`, { params: { page, limit } }));
};

/**
 * Tạo yêu cầu tồn kho
 */
const createStockRequest = (data: CreateStockRequestInput) => {
  assertStockRequestIds(data);
  const account = stockRequestAccount();
  const attempt = retainStockRequestAttempt(data.fromBranchId);
  return axios.post<ApiEnvelope<StockRequestDto>>("/stock-requests", data).then(response => {
    resolveStockRequestAttempt(data.fromBranchId, attempt, account);
    return response;
  }, (error: unknown) => {
    const status = (error as { response?: { status?: number } } | null)?.response?.status;
    if (status && status >= 400 && status < 500 && status !== 408) {
      resolveStockRequestAttempt(data.fromBranchId, attempt, account);
      throw error;
    }
    throw new StockRequestRecoveryError();
  });
};

/**
 * Cập nhật yêu cầu (chỉ pending)
 */
const updateStockRequestInfo = (id: EntityId, data: UpdateStockRequestInput) => {
  assertStockRequestIds(data);
  return axios.put<ApiEnvelope<null>>(`/stock-requests/${id}`, data);
};

/**
 * Xóa yêu cầu (chỉ pending)
 */
const deleteStockRequest = (id: EntityId) => {
  return axios.delete<ApiEnvelope<null>>(`/stock-requests/${id}`);
};

/* ======================================================
   ADMIN TỔNG
====================================================== */

/**
 * Lấy danh sách yêu cầu chờ duyệt
 */
const getPendingStockRequests = () => {
  return loadAllPages((page, limit) => axios.get<ApiEnvelope<StockRequestDto[]>>("/admin/stock-requests/pending", { params: { page, limit } }));
};

/**
 * Duyệt yêu cầu → tạo TransferReceipt
 */
const approveStockRequest = (id: EntityId) => {
  return axios.post<ApiEnvelope<null>>(`/admin/stock-requests/${id}/approve`);
};

/**
 * Từ chối yêu cầu
 */
const rejectStockRequest = (id: EntityId, note: string) => {
  return axios.post<ApiEnvelope<null>>(`/admin/stock-requests/${id}/reject`, { note });
};

export {
  // branch admin
  getMyStockRequests,
  createStockRequest,
  updateStockRequestInfo,
  deleteStockRequest,

  // super admin
  getPendingStockRequests,
  approveStockRequest,
  rejectStockRequest,
};
