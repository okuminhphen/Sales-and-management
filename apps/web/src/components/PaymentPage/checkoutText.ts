import type { CheckoutProblem, PaymentMode } from "../../services/checkoutService";
import { formatCartMoney } from "../../utils/cartMoney";

export const formatMoney = (value: unknown): string => {
  const formatted = formatCartMoney(value);
  return formatted === null ? "—" : `${formatted} ₫`;
};

export const paymentModeText: Record<PaymentMode, { label: string; note: string }> = {
  cash_pickup: { label: "Tiền mặt khi nhận hàng", note: "Cửa hàng giữ hàng 2 giờ để xác nhận đơn. Bạn trả tiền tại quầy khi đến lấy." },
  vnpay: { label: "VNPay", note: "Trả ngay qua cổng VNPay. Hàng được giữ 15 phút để thanh toán." },
  none: { label: "Không cần thanh toán", note: "Đơn này có tổng tiền bằng 0." },
};

const voucherReasons: Record<string, string> = {
  not_usable: "Mã này không dùng được hoặc đã hết hạn.",
  below_minimum: "Đơn chưa đạt giá trị tối thiểu của mã này.",
  branch_excluded: "Mã này không dùng ở điểm nhận bạn chọn.",
  used_up: "Mã này đã hết lượt dùng.",
  already_used: "Bạn đã dùng hết lượt của mã này.",
};
export const voucherReason = (reason?: string): string => voucherReasons[reason ?? ""] ?? voucherReasons.not_usable!;

const answers: Record<string, string> = {
  PRICE_CHANGED: "Giá vừa thay đổi nên chưa tạo đơn. Hãy xem lại tổng tiền mới rồi bấm đặt lần nữa.",
  QUOTE_EXPIRED: "Báo giá đã quá 15 phút nên chưa tạo đơn. Hãy xem lại tổng tiền rồi bấm đặt lần nữa.",
  PAYMENT_MODE_UNAVAILABLE: "Cách trả tiền này vừa ngừng nên chưa tạo đơn. Hãy chọn lại.",
  BRANCH_UNAVAILABLE: "Điểm nhận này vừa ngừng nhận khách. Hãy chọn điểm nhận khác.",
  TOO_MANY_OPEN_ORDERS: "Bạn đang có ba đơn chờ cửa hàng xác nhận. Hãy đợi các đơn đó được xác nhận rồi đặt thêm.",
  STORE_CLOSED: "Cửa hàng vừa tạm đóng nên không nhận đơn mới.",
  CHECKOUT_KEY_REUSED: "Lần đặt trước đã tạo đơn với thông tin khác. Hãy kiểm tra lịch sử đơn trước khi đặt thêm.",
  INVALID_INPUT: "Thông tin đặt hàng không hợp lệ. Hãy kiểm tra giỏ hàng, người nhận và số điện thoại.",
  CUSTOMER_PROFILE_REQUIRED: "Hãy đăng nhập bằng tài khoản mua hàng của cửa hàng này để đặt hàng.",
  RATE_LIMITED: "Bạn thao tác hơi nhanh. Hãy đợi một phút rồi thử lại.",
};
export const problemText = ({ code }: CheckoutProblem, names: readonly string[]): string => {
  const goods = names.join(", ") || "Một món trong giỏ";
  if (code === "OUT_OF_STOCK") return `${goods} vừa hết ở điểm nhận này. Hãy chọn điểm nhận khác hoặc giảm số lượng.`;
  if (code === "PRODUCT_UNAVAILABLE") return `${goods} không còn được bán. Hãy bỏ khỏi giỏ hàng để đặt các món còn lại.`;
  return answers[code ?? ""] ?? "Chưa lấy được giá từ cửa hàng. Hãy thử lại.";
};
