import type { V2FulfillmentStatus } from "../types/order-v2";

export const fulfillmentStatusText: Record<V2FulfillmentStatus, string> = {
  unfulfilled: "Chưa xử lý",
  preparing: "Đang chuẩn bị",
  ready_for_pickup: "Sẵn sàng nhận hàng",
  shipping: "Đang giao",
  fulfilled: "Đã bàn giao",
  exception: "Có sự cố",
  cancelled: "Đã hủy",
};
