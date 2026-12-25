import type { OrderStep } from "../../services/orderService";
import type { OrderDto } from "../../types/order";

type Where = Pick<OrderDto, "status" | "fulfillmentStatus" | "fulfillmentType">;
export type StepAction = OrderStep["action"];

/** The one step that takes a pickup order further. The server decides again. */
export const nextStep = ({ status, fulfillmentStatus, fulfillmentType }: Where): Exclude<StepAction, "cancel"> | null => {
  if (fulfillmentType !== "store_pickup") return null;
  if (status === "PENDING") return "confirm";
  if (status !== "CONFIRMED") return null;
  if (fulfillmentStatus === "ready_for_pickup") return "handover";
  return fulfillmentStatus === "preparing" || fulfillmentStatus === "unfulfilled" ? "ready" : null;
};

export const canCancel = ({ status, fulfillmentType }: Where): boolean =>
  fulfillmentType === "store_pickup" && (status === "PENDING" || status === "CONFIRMED");

/** What staff must collect, in the exact form the server compares, or null when there is nothing to collect. */
export const cashDue = ({ paymentMode, totalPrice }: Pick<OrderDto, "paymentMode" | "totalPrice">): string | null =>
  paymentMode === "cash_pickup" && !/^0(\.0+)?$/.test(totalPrice) ? totalPrice : null;

export const stepText: Record<StepAction, { button: string; title: string }> = {
  confirm: { button: "Xác nhận đơn", title: "Xác nhận đơn hàng" },
  ready: { button: "Báo sẵn sàng", title: "Hàng đã sẵn sàng" },
  handover: { button: "Bàn giao", title: "Bàn giao cho khách" },
  cancel: { button: "Hủy", title: "Hủy đơn hàng" },
};

const refusals: Record<string, string> = {
  PAYMENT_NOT_SETTLED: "Khách chưa trả đủ, hoặc còn một giao dịch chưa rõ kết quả. Hãy kiểm tra thanh toán của đơn.",
  HOLD_EXPIRED: "Hàng của đơn này không còn được giữ. Hãy hủy đơn và mời khách đặt lại.",
  CASH_AMOUNT_MISMATCH: "Số tiền trên màn hình không khớp với tổng đơn. Hãy tải lại rồi thu đúng số mới.",
  PAYMENT_UNRESOLVED: "Shop còn giữ tiền của khách, hoặc có giao dịch chưa rõ kết quả, nên chưa thể hủy.",
  ORDER_STATE_CHANGED: "Đơn này vừa đổi trạng thái. Danh sách đã được tải lại.",
  ORDER_NOT_FOUND: "Không còn tìm thấy đơn này trong shop.",
  FORBIDDEN: "Bạn không có quyền xử lý đơn của chi nhánh này.",
};
export const refusalText = (code?: string): string => refusals[code ?? ""] ?? "Chưa rõ thao tác đã được ghi hay chưa. Bấm lại cũng không làm hai lần.";
