import type { OrderStep } from "../../services/orderService";
import type { OrderDto } from "../../types/order";

type Where = Pick<OrderDto, "status" | "fulfillmentStatus" | "fulfillmentType">;
export type StepAction = OrderStep["action"];

/** The one step that takes a pickup order further, also after a problem was solved. The server decides again. */
export const nextStep = ({ status, fulfillmentStatus, fulfillmentType }: Where): Exclude<StepAction, "cancel" | "exception"> | null => {
  if (fulfillmentType !== "store_pickup") return null;
  if (status === "PENDING") return "confirm";
  if (status !== "CONFIRMED") return null;
  if (fulfillmentStatus === "ready_for_pickup") return "handover";
  return fulfillmentStatus === "preparing" || fulfillmentStatus === "unfulfilled" || fulfillmentStatus === "exception" ? "ready" : null;
};

export const canCancel = ({ status, fulfillmentType }: Where): boolean =>
  fulfillmentType === "store_pickup" && (status === "PENDING" || status === "CONFIRMED");

/** A problem is for an order that is open and paid. Whether it is paid shows in its payments. */
export const canReport = (order: Where): boolean => canCancel(order) && order.fulfillmentStatus !== "exception";

/** What staff must collect, in the exact form the server compares, or null when there is nothing to collect. */
export const cashDue = ({ paymentMode, totalPrice }: Pick<OrderDto, "paymentMode" | "totalPrice">): string | null =>
  paymentMode === "cash_pickup" && !/^0(\.0+)?$/.test(totalPrice) ? totalPrice : null;

export const stepText: Record<StepAction, { button: string; title: string }> = {
  confirm: { button: "Xác nhận đơn", title: "Xác nhận đơn hàng" },
  ready: { button: "Báo sẵn sàng", title: "Hàng đã sẵn sàng" },
  handover: { button: "Bàn giao", title: "Bàn giao cho khách" },
  exception: { button: "Báo sự cố", title: "Báo sự cố của đơn" },
  cancel: { button: "Hủy", title: "Hủy đơn hàng" },
};

export const doneText: Record<StepAction, string> = {
  confirm: "Đã xác nhận", ready: "Đã báo sẵn sàng", handover: "Đã bàn giao", exception: "Đã ghi sự cố của", cancel: "Đã hủy",
};

const refusals: Record<string, string> = {
  PAYMENT_NOT_SETTLED: "Khách chưa trả đủ, có giao dịch chưa rõ kết quả hoặc có khoản hoàn đang chờ. Hãy xem phần tiền trong chi tiết đơn.",
  HOLD_EXPIRED: "Hàng của đơn này không còn được giữ. Hãy hủy đơn và mời khách đặt lại.",
  CASH_AMOUNT_MISMATCH: "Số tiền trên màn hình không khớp với tổng đơn. Hãy tải lại rồi thu đúng số mới.",
  PAYMENT_UNRESOLVED: "Shop còn giữ tiền của khách, hoặc có khoản tiền chưa rõ kết quả. Hãy mở chi tiết đơn, phần tiền. Khi hoàn tiền xong, đơn tự hủy.",
  ORDER_NOT_PAID: "Khách chưa trả tiền cho đơn này. Nếu không giao được, hãy hủy đơn.",
  ORDER_STATE_CHANGED: "Đơn này vừa đổi trạng thái. Danh sách đã được tải lại.",
  ORDER_NOT_FOUND: "Không còn tìm thấy đơn này trong shop.",
  FORBIDDEN: "Bạn không có quyền xử lý đơn của chi nhánh này.",
};
export const refusalText = (code?: string): string => refusals[code ?? ""] ?? "Chưa rõ thao tác đã được ghi hay chưa. Bấm lại cũng không làm hai lần.";
