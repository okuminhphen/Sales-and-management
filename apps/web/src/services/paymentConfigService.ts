import { isAxiosError, type AxiosResponse } from "axios";

import { adminApi } from "../middlewares/axiosConfig";

/** How a shop takes VNPay. The secret never comes back from the server. */
export type PaymentConfig = {
  /** False when the server has no key to lock secrets with. */
  available: boolean;
  source: "shop" | "platform" | null;
  tmnCode: string | null;
  verifiedAt: string | null;
  ipnUrl: string;
};

const PATH = "/payment-config/vnpay";
const textOrNull = (value: unknown): value is string | null => value === null || typeof value === "string";

const read = ({ data }: AxiosResponse<{ data?: Partial<PaymentConfig> }>): PaymentConfig => {
  const config = data?.data;
  if (typeof config?.available !== "boolean" || !(config.source === null || config.source === "shop" || config.source === "platform")
      || !textOrNull(config.tmnCode) || !textOrNull(config.verifiedAt) || typeof config.ipnUrl !== "string") {
    throw new TypeError("Invalid payment config");
  }
  return config as PaymentConfig;
};

export const paymentConfig = {
  load: () => adminApi.get(PATH).then(read),
  /** The server asks VNPay first and saves nothing that VNPay refuses. */
  connect: (merchant: { tmnCode: string; hashSecret: string }) => adminApi.put(PATH, merchant).then(read),
  stop: () => adminApi.delete(PATH).then(read),
};

const messages: Record<string, string> = {
  VNPAY_REJECTED: "VNPay không nhận mã kết nối hoặc chuỗi bí mật này. Hãy xem lại trong trang merchant của VNPay.",
  VNPAY_UNREACHABLE: "Chưa hỏi được VNPay nên chưa lưu gì. Hãy thử lại sau ít phút.",
  RATE_LIMITED: "Bạn đã thử quá nhiều lần. Hãy chờ rồi thử lại.",
  FORBIDDEN: "Tài khoản của bạn không được đổi nơi nhận tiền.",
  PAYMENT_CONFIG_DISABLED: "Máy chủ chưa được cài khóa để giữ chuỗi bí mật.",
};
export const paymentConfigProblem = (error: unknown): string => {
  const code = isAxiosError<{ error?: { code?: string } }>(error) ? error.response?.data?.error?.code : undefined;
  return (code && messages[code]) || "Chưa lưu được. Hãy tải lại trang để xem shop đang nhận tiền ở đâu.";
};
