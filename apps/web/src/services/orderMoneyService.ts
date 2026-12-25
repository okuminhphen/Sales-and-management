import { isAxiosError, type AxiosResponse } from "axios";

import { adminApi } from "../middlewares/axiosConfig";

export type RefundRecord = { id: string; paymentId: string; status: string; amount: string; reason: string; reference: string | null; createdAt: string; completedAt: string | null };
export type PaymentRecord = { id: string; provider: string; status: string; amount: string; transactionId: string | null; createdAt: string; paidAt: string | null; refunds: RefundRecord[] };

const strings = (value: object, ...names: string[]): boolean => names.every((name) => typeof (value as Record<string, unknown>)[name] === "string");
const isRefund = (value: unknown): value is RefundRecord => typeof value === "object" && value !== null && strings(value, "id", "status", "amount", "reason");
const isPayment = (value: unknown): value is PaymentRecord => typeof value === "object" && value !== null
  && strings(value, "id", "provider", "status", "amount", "createdAt") && Array.isArray((value as PaymentRecord).refunds) && (value as PaymentRecord).refunds.every(isRefund);

const readPayments = ({ data }: AxiosResponse<{ data?: { payments?: unknown } }>): PaymentRecord[] => {
  const payments = data?.data?.payments;
  if (!Array.isArray(payments) || !payments.every(isPayment)) throw new TypeError("Invalid payments of an order");
  return payments;
};

/** What the shop collected for an order and gave back. The shop moves the money itself, this only records it. Safe to send again. */
export const orderMoney = {
  load: (orderId: string) => adminApi.get(`/orders/${orderId}/payments`).then(readPayments),
  openRefund: (paymentId: string, reason: string) => adminApi.post(`/payments/${paymentId}/refunds`, { reason }),
  completeRefund: (refundId: string, reference: string) => adminApi.post(`/refunds/${refundId}/complete`, { reference }),
  cancelRefund: (refundId: string) => adminApi.post(`/refunds/${refundId}/cancel`, {}),
};

const messages: Record<string, string> = {
  PAYMENT_NOT_REFUNDABLE: "Khoản này không còn tiền để hoàn.",
  ORDER_ALREADY_HANDED_OVER: "Khách đã nhận hàng của đơn này nên không hoàn được ở đây.",
  REFUND_CLOSED: "Khoản hoàn này đã được người khác xử lý.",
  REFERENCE_USED: "Mã giao dịch này đã dùng cho một khoản hoàn khác. Hãy kiểm tra lại.",
  FORBIDDEN: "Chỉ chủ shop được hoàn tiền.",
};
export const orderMoneyProblem = (error: unknown): string => {
  const code = isAxiosError<{ error?: { code?: string } }>(error) ? error.response?.data?.error?.code : undefined;
  return (code && messages[code]) || "Chưa rõ thao tác đã được ghi hay chưa. Bấm lại cũng không làm hai lần.";
};
