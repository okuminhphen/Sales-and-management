import { customerApi as axios } from "../middlewares/axiosConfig";
import { parseV2EntityId, parseV2Money } from "./database-v2.contract";
import type { ApiEnvelope } from "../types/http";

export type OrderPaymentStatus = {
  orderId: string; paymentStatus: "unpaid" | "pending" | "partially_paid" | "paid" | "refunded";
  totalAmount: string; amountPaid: string;
  recovery?: { action: "pay" | "wait" | "none" } | { action: "resume"; requestKey: string; expiresAt: string };
};
export const getOrderPaymentStatus = async (orderId: string) => {
  if (!parseV2EntityId(orderId)) throw new TypeError("Invalid payment order ID");
  const response = await axios.get<ApiEnvelope<OrderPaymentStatus>>(`/order/${orderId}/payment-status`);
  const state = response.data?.DT;
  if (+response.data.EC !== 0 || !state || state.orderId !== orderId || !parseV2Money(state.totalAmount)
      || !parseV2Money(state.amountPaid) || !["unpaid", "pending", "partially_paid", "paid", "refunded"].includes(state.paymentStatus)) {
    throw new TypeError("Invalid payment status response");
  }
  if (state.recovery !== undefined) {
    const recovery = state.recovery;
    if (!recovery || !["pay", "resume", "wait", "none"].includes(recovery.action)
        || (recovery.action === "resume" && (typeof recovery.requestKey !== "string" || !REQUEST_KEY_PATTERN.test(recovery.requestKey)
          || typeof recovery.expiresAt !== "string" || !Number.isFinite(Date.parse(recovery.expiresAt))))) {
      throw new TypeError("Invalid payment recovery response");
    }
  }
  return response;
};
export const getPaymentCapabilities = async () => {
  const response = await axios.get<ApiEnvelope<{ vnPayEnabled: boolean; payAtPickupEnabled: false }>>("/payment-capabilities");
  if (+response.data.EC !== 0 || typeof response.data.DT?.vnPayEnabled !== "boolean"
      || response.data.DT.payAtPickupEnabled !== false) throw new TypeError("Invalid payment capabilities");
  return response.data.DT;
};

export interface CreateVnPayPaymentInput {
  orderId: string;
  requestKey: string;
  locale?: "vn" | "en";
  bankCode?: string;
}

export interface CreateVnPayPaymentResponse {
  vnpUrl: string;
}

const REQUEST_KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/;
const BANK_CODE_PATTERN = /^[A-Za-z0-9]{3,20}$/;

const creatPayment = (paymentData: CreateVnPayPaymentInput) => {
  if (!parseV2EntityId(paymentData.orderId)) throw new TypeError("Invalid payment order ID");
  if (!REQUEST_KEY_PATTERN.test(paymentData.requestKey) ||
      (paymentData.locale !== undefined && paymentData.locale !== "vn" && paymentData.locale !== "en") ||
      (paymentData.bankCode !== undefined && !BANK_CODE_PATTERN.test(paymentData.bankCode))) {
    throw new TypeError("Invalid payment request");
  }
  return axios.post<CreateVnPayPaymentResponse>("/create-payment-url", paymentData);
};
const getPaymentReturn = (queryString: string) => {
  return axios.get(`/payment-return?${queryString}`);
};
const getPaymentMethods = () => {
  return axios.get("/payment-methods");
};
export { creatPayment, getPaymentReturn, getPaymentMethods };
