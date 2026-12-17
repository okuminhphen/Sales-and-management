import type { V2CatalogImage } from "./catalog-v2";
import type { V2Order, V2OrderItem, V2OrderStatus } from "./order-v2";

/** Compatibility names used by existing screens; the data shape is the strict V2 read model. */
export type OrderStatus = V2OrderStatus;
export interface OrderDetailDto extends Omit<V2OrderItem, "productImage"> {
  productImage: V2CatalogImage[] | null;
}
export interface OrderDto extends Omit<V2Order, "ordersDetails"> {
  ordersDetails: OrderDetailDto[];
}

/** Receipt returned after a successful online-pickup checkout. */
export interface CreatedOrderDto {
  orderId: string;
}

export interface CheckoutItemInput {
  variantId: string;
  quantity: number;
}

/** Strict command accepted by POST /order/create. */
export interface CreateOrderInput {
  checkoutKey: string;
  branchId: string;
  recipientName: string;
  recipientPhone: string;
  voucherCode: string | null;
  items: CheckoutItemInput[];
}

export interface FetchOrdersInput {
  role: string;
  branchId?: string | null;
}

export interface UpdateOrderStatusInput {
  orderId: number | string;
  updatedData: { status: OrderStatus };
}
