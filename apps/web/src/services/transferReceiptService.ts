import { adminApi as axios } from "../middlewares/axiosConfig";
import type { ApiEnvelope, EntityId, QueryParameters } from "../types/http";
import type { TransferReceiptDto } from "../types/inventory";
import { loadAllPages } from "./pagination";
import { parseV2EntityId } from "./database-v2.contract";

/**
 * Lấy danh sách tất cả phiếu chuyển kho
 */
const getAllTransferReceipts = (query: QueryParameters = {}) => {
  return loadAllPages((page, limit) => axios.get<ApiEnvelope<TransferReceiptDto[]>>("/transfer-receipts", {
    params: { ...query, page, limit },
  }));
};

/**
 * Lấy chi tiết phiếu chuyển kho
 */
const getTransferReceiptDetail = (id: EntityId) => {
  return axios.get<ApiEnvelope<TransferReceiptDto>>(`/transfer-receipts/${id}`);
};

/**
 * Duyệt phiếu chuyển kho
 */
const approveTransferReceipt = (id: EntityId) => {
  return axios.post<ApiEnvelope<TransferReceiptDto>>(`/transfer-receipts/${id}/approve`);
};

/**
 * Từ chối phiếu chuyển kho
 */
const rejectTransferReceipt = (
  id: EntityId,
  reason: string,
) => {
  return axios.post<ApiEnvelope<null>>(`/transfer-receipts/${id}/reject`, { reason });
};

/**
 * Hủy phiếu chuyển kho
 */
const cancelTransferReceipt = (id: EntityId) => {
  return axios.post<ApiEnvelope<null>>(`/transfer-receipts/${id}/cancel`);
};

export {
  getAllTransferReceipts,
  getTransferReceiptDetail,
  approveTransferReceipt,
  rejectTransferReceipt,
  cancelTransferReceipt,
};

export type TransferReceiveItem = { itemId: string; receivedQuantity: number; lostQuantity: number; nonSellableQuantity: number };
const validId = (id: EntityId): string => {
  const value = parseV2EntityId(id);
  if (!value) throw new TypeError("Invalid transfer ID");
  return value;
};
const validateItems = (items: TransferReceiveItem[], discrepancy: boolean) => {
  if (!Array.isArray(items) || items.length === 0 || items.length > 100) throw new TypeError("Invalid receiving items");
  const ids = new Set<string>();
  for (const item of items) {
    const id = validId(item.itemId);
    if (ids.has(id)) throw new TypeError("Duplicate receiving item");
    ids.add(id);
    if ([item.receivedQuantity, item.lostQuantity, item.nonSellableQuantity].some(quantity =>
      !Number.isInteger(quantity) || quantity < 0 || quantity > 2_147_483_647)) throw new TypeError("Invalid receiving quantity");
    if (!discrepancy && (item.receivedQuantity === 0 || item.lostQuantity !== 0 || item.nonSellableQuantity !== 0)) throw new TypeError("Full receipt must not contain a discrepancy");
  }
  if (discrepancy && !items.some(item => item.lostQuantity > 0 || item.nonSellableQuantity > 0)) throw new TypeError("A discrepancy is required");
};
const validateNote = (note: string) => {
  const value = note.trim();
  if (!value || value.length > 500) throw new TypeError("A note of 1–500 characters is required");
  return value;
};
export const dispatchTransferReceipt = (id: EntityId) => axios.post(`/transfer-receipts/${validId(id)}/dispatch`);
export const completeTransferReceipt = (id: EntityId, input: { items: TransferReceiveItem[] }) => {
  validId(id); validateItems(input.items, false);
  return axios.post(`/transfer-receipts/${id}/complete`, input);
};
export const recordTransferDiscrepancy = (id: EntityId, input: { items: TransferReceiveItem[]; note: string }) => {
  validId(id); validateItems(input.items, true);
  return axios.post(`/transfer-receipts/${id}/record-discrepancy`, { ...input, note: validateNote(input.note) });
};
export const approveTransferDiscrepancy = (id: EntityId, note: string) =>
  axios.post(`/transfer-receipts/${validId(id)}/approve-discrepancy`, { note: validateNote(note) });
