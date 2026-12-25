import { adminApi } from "../middlewares/axiosConfig";
import type { OrderDto } from "../types/order";
import { parseV2Order } from "./order-v2.contract";
import { toOrderDto } from "./orderService";

/** Why an order waits for somebody of the shop, most urgent first. The server decides which one it is. */
export const orderNeeds = ["refund", "exception", "payment", "overdue", "confirm", "prepare"] as const;
export type OrderNeed = (typeof orderNeeds)[number];
export type OrderNeeds = Record<OrderNeed, number>;
export type ShopOrder = OrderDto & { need: OrderNeed | null };
export type ShopOrderQuery = {
  need?: OrderNeed | "any"; status?: "pending" | "confirmed" | "completed" | "cancelled"; search: string; page: number; limit?: number;
};
export type ShopOrderPage = { orders: ShopOrder[]; page: number; limit: number; totalItems: number; needs: OrderNeeds };

const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const readOrder = (value: unknown): ShopOrder => {
  const order = parseV2Order(value);
  const need = (value as { need?: unknown } | null)?.need;
  if (!order || (need !== null && !orderNeeds.includes(need as OrderNeed))) throw new TypeError("Invalid order of the shop");
  return { ...toOrderDto(order), need: need as OrderNeed | null };
};

export const shopOrders = {
  async list({ search, ...query }: ShopOrderQuery, signal?: AbortSignal): Promise<ShopOrderPage> {
    const term = search.trim();
    const { data } = await adminApi.get<{ data?: Partial<ShopOrderPage> }>("/orders", { params: { ...query, ...(term && { search: term }) }, signal });
    const page = data?.data;
    if (!page || !Array.isArray(page.orders) || !isCount(page.page) || !isCount(page.limit) || !isCount(page.totalItems)
      || !page.needs || !orderNeeds.every((need) => isCount(page.needs?.[need]))) throw new TypeError("Invalid orders of the shop");
    return { page: page.page, limit: page.limit, totalItems: page.totalItems, needs: page.needs, orders: page.orders.map(readOrder) };
  },
};
