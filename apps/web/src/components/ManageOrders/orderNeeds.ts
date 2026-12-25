import type { OrderNeed } from "../../services/shopOrdersService";
import type { UiStatus } from "../ui";

export const needView: Record<OrderNeed, { label: string; status: UiStatus }> = {
  refund: { label: "Chờ hoàn tiền", status: "danger" },
  exception: { label: "Có sự cố", status: "danger" },
  payment: { label: "Tiền chưa rõ", status: "danger" },
  overdue: { label: "Quá hạn lấy", status: "warning" },
  confirm: { label: "Chờ xác nhận", status: "warning" },
  prepare: { label: "Cần chuẩn bị", status: "info" },
};
/** The server refuses every step of these until somebody has looked at the money. */
export const isAboutMoney = (need: OrderNeed | null): boolean => need === "refund" || need === "payment";
