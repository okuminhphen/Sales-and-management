import type { OrderStatus } from "../../types/order";
import type { UiStatus } from "../ui";

export const orderStatusView: Record<OrderStatus, { label: string; status: UiStatus }> = {
  CANCELLED: { label: "Đã hủy", status: "danger" },
  COMPLETED: { label: "Hoàn tất", status: "success" },
  CONFIRMED: { label: "Đã xác nhận", status: "info" },
  PENDING: { label: "Chờ xác nhận", status: "warning" },
};
