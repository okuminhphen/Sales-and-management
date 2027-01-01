import { shopKey } from "../config/shop";

export const stockRequestAccount = (): string => {
  try {
    const account = JSON.parse(sessionStorage.getItem(shopKey("adminInfo")) ?? "null")?.accountId;
    return account ? String(account) : "guest";
  } catch { return "guest"; }
};
const keyFor = (branchId: string, account = stockRequestAccount()) =>
  shopKey(`stock-request-create-recovery:${account}:${branchId}`);

export class StockRequestRecoveryError extends Error {
  constructor() {
    super("Chưa xác nhận được kết quả gửi yêu cầu trước. Quay lại danh sách, tải lại và đối chiếu trước khi mở khóa tạo mới để tránh trùng yêu cầu.");
    this.name = "StockRequestRecoveryError";
  }
}

export const hasUncertainStockRequest = (branchId: string): boolean =>
  sessionStorage.getItem(keyFor(branchId)) !== null;

export const retainStockRequestAttempt = (branchId: string): string => {
  if (hasUncertainStockRequest(branchId)) throw new StockRequestRecoveryError();
  const attempt = crypto.randomUUID();
  sessionStorage.setItem(keyFor(branchId), attempt);
  return attempt;
};

// Acknowledged responses or an explicit operator reconciliation may resolve it.
export const resolveStockRequestAttempt = (branchId: string, attempt?: string, account = stockRequestAccount()): void => {
  const key = keyFor(branchId, account);
  if (attempt === undefined || sessionStorage.getItem(key) === attempt) sessionStorage.removeItem(key);
};
