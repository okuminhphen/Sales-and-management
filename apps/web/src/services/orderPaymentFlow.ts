import { sameLogin } from "../config/session";
import { shopKey } from "../config/shop";
import { creatPayment, getOrderPaymentStatus } from "./paymentService";

export const newPaymentRequestKey = () => `payment-vnpay:${crypto.randomUUID()}`;
export const paymentFailureCode = (failure: unknown): string | undefined => {
  const response = (failure as { response?: { status?: number; data?: { code?: unknown } } })?.response;
  return response?.status === 409 && typeof response.data?.code === "string" ? response.data.code : undefined;
};
export const paymentFailureMessage = (failure: unknown): string => {
  switch (paymentFailureCode(failure)) {
    case "PAYMENT_ATTEMPT_FAILED": return "Lần thanh toán trước đã thất bại. Bạn có thể thử lại cho cùng đơn hàng.";
    case "PAYMENT_REDIRECT_EXPIRED": return "Liên kết thanh toán đã hết hạn. Hãy kiểm tra lại hoặc liên hệ hỗ trợ để đối soát trước khi thanh toán thêm.";
    case "PAYMENT_IN_PROGRESS": return "Giao dịch đang chờ xác nhận. Hãy chờ đối soát và kiểm tra lại; chưa thanh toán thêm.";
    case "ORDER_NOT_PAYABLE": return "Đơn chưa đủ điều kiện thanh toán. Hãy kiểm tra trạng thái đơn hoặc liên hệ hỗ trợ.";
    default: return "Chưa hoàn tất thanh toán. Lần thử lại sẽ tiếp tục đơn cũ, không tạo thêm đơn. Kiểm tra lịch sử nếu đã bị trừ tiền.";
  }
};

/** Re-read authoritative state before every attempt, including retries from another tab. */
export async function continueOrderPayment(orderId: string, requestKey: string,
  rememberKey: (key: string) => void, isCurrent: () => boolean) {
  const token = sessionStorage.getItem(shopKey("token"));
  const assertCurrent = () => {
    if (!isCurrent() || !sameLogin(sessionStorage.getItem(shopKey("token")), token)) throw new Error("Payment session changed");
  };
  const payment = (await getOrderPaymentStatus(orderId)).data.DT;
  assertCurrent();
  if (payment.paymentStatus === "paid") return { kind: "paid" as const };
  if (payment.recovery?.action === "wait" || (payment.paymentStatus === "pending" && payment.recovery?.action !== "resume")) {
    return { kind: "blocked" as const, message: "Giao dịch chưa rõ kết quả. Hãy chờ đối soát, kiểm tra lại hoặc liên hệ hỗ trợ; chưa thanh toán thêm." };
  }
  if (payment.recovery?.action === "none" || payment.paymentStatus === "refunded") {
    return { kind: "blocked" as const, message: "Đơn hiện không thể thanh toán tiếp. Hãy xem chi tiết đơn hoặc liên hệ hỗ trợ." };
  }
  const key = payment.recovery?.action === "resume" ? payment.recovery.requestKey : requestKey;
  rememberKey(key);
  const response = await creatPayment({ orderId, requestKey: key, locale: "vn" });
  assertCurrent();
  const url = new URL(response.data.vnpUrl);
  if (url.protocol !== "https:") throw new TypeError("Unsafe payment redirect");
  return { kind: "redirect" as const, url: url.href };
}
