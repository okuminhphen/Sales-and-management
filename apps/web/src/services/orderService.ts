import axios, { customerApi, adminApi } from "../middlewares/axiosConfig";
import type { AxiosResponse, AxiosInstance } from "axios";
import type { ApiEnvelope, EntityId } from "../types/http";
import { parseV2EntityId } from "./database-v2.contract";
import { parseV2OrderDetailResponse, parseV2OrderListResponse } from "./order-v2.contract";
import type {
  CreatedOrderDto,
  CreateOrderInput,
  OrderDto,
  UpdateOrderStatusInput,
} from "../types/order";
import type { V2Order } from "../types/order-v2";
import { loadAllPages } from "./pagination";

const CHECKOUT_KEY_PATTERN = /^[A-Za-z0-9._:-]{1,120}$/;
const VOUCHER_CODE_PATTERN = /^[A-Za-z0-9_-]{1,50}$/;
type OrderListEnvelope = ApiEnvelope<unknown> & { pagination?: unknown };

const requireOrderId = (value: EntityId, label = "order ID"): string => {
  const id = parseV2EntityId(value);
  if (!id) throw new TypeError(`Invalid ${label}`);
  return id;
};

const toOrderDto = (order: V2Order): OrderDto => ({
  ...order,
  ordersDetails: order.ordersDetails.map((item) => ({
    ...item,
    productImage: item.productImage ? [...item.productImage] : null,
  })),
});

const adaptOrderDetailResponse = (
  response: AxiosResponse<ApiEnvelope<unknown>>,
): AxiosResponse<ApiEnvelope<OrderDto>> => {
  const order = parseV2OrderDetailResponse(response.data);
  if (!order) throw new TypeError("Invalid V2 order detail response");
  return { ...response, data: { ...response.data, DT: toOrderDto(order) } };
};

const adaptOrderListResponse = (
  response: AxiosResponse<OrderListEnvelope>,
): AxiosResponse<ApiEnvelope<OrderDto[]>> => {
  const page = parseV2OrderListResponse(response.data);
  if (!page) throw new TypeError("Invalid V2 order list response");
  return { ...response, data: { ...response.data, DT: page.orders.map(toOrderDto) } };
};

const getOrderList = (path: string, client: AxiosInstance) =>
  loadAllPages((page, limit) => client.get<OrderListEnvelope>(path, { params: { page, limit } })
    .then(adaptOrderListResponse));

const assertCheckoutItems = (items: unknown): void => {
  if (!Array.isArray(items) || items.length === 0 || items.length > 100) {
    throw new TypeError("Checkout requires between 1 and 100 items");
  }
  for (const item of items) {
    if (typeof item !== "object" || item === null || Array.isArray(item)) {
      throw new TypeError("Invalid checkout item");
    }
    const { variantId, quantity } = item as Record<string, unknown>;
    if (!parseV2EntityId(variantId)) {
      throw new TypeError("Invalid checkout entity ID");
    }
    if (!Number.isInteger(quantity) || (quantity as number) < 1 || (quantity as number) > 2_147_483_647) {
      throw new TypeError("Invalid checkout quantity");
    }
  }
};

const assertCheckoutBase = (data: { checkoutKey: string; branchId: string; items: unknown }): void => {
  if (!CHECKOUT_KEY_PATTERN.test(data.checkoutKey)) {
    throw new TypeError("Invalid checkout key");
  }
  if (!parseV2EntityId(data.branchId)) {
    throw new TypeError("Invalid checkout entity ID");
  }
  assertCheckoutItems(data.items);
};

const createOrder = (orderData: CreateOrderInput) => {
  assertCheckoutBase(orderData);
  if (orderData.recipientName.trim().length === 0 || orderData.recipientName.length > 255 ||
      orderData.recipientPhone.trim().length === 0 || orderData.recipientPhone.length > 30 ||
      (orderData.voucherCode !== null && !VOUCHER_CODE_PATTERN.test(orderData.voucherCode))) {
    throw new TypeError("Invalid online pickup checkout");
  }
  return customerApi.post<ApiEnvelope<CreatedOrderDto>>("/order/create", orderData);
};

const updateOrderStatus = (
  orderId: EntityId,
  updatedData: UpdateOrderStatusInput["updatedData"],
) => {
  const id = requireOrderId(orderId);
  let transition: Promise<unknown>;
  if (updatedData.status === "CONFIRMED") {
    transition = adminApi.post(`/order/${id}/confirm`, {});
  } else if (updatedData.status === "CANCELLED") {
    transition = adminApi.post(`/order/${id}/cancel`, {
      reason: "Cancelled by an authorized user",
    });
  } else {
    return Promise.reject(new TypeError(`Unsupported order transition: ${updatedData.status}`));
  }
  return transition.then(() => adminApi.get<ApiEnvelope<unknown>>(`/order/${id}`).then(adaptOrderDetailResponse));
};

const getOrder = (orderId: EntityId) => {
  const id = requireOrderId(orderId);
  return axios.get<ApiEnvelope<unknown>>(`/order/${id}`).then(adaptOrderDetailResponse);
};

const getOrdersByUserId = (userId: EntityId) => {
  const id = requireOrderId(userId, "customer account ID");
  return getOrderList(`/order/read/${id}`, customerApi);
};

const deleteOrder = (orderId: EntityId) => {
  const id = requireOrderId(orderId);
  return adminApi.post<ApiEnvelope<{ orderId: string }>>(`/order/${id}/cancel`, {
    reason: "Cancelled by an authorized user",
  });
};
const fetchAllOrders = () => {
  return getOrderList("/order/read", adminApi);
};
const fetchOrdersByBranch = (branchId: EntityId) => {
  const id = requireOrderId(branchId, "order branch ID");
  return getOrderList(`/order/branch/${id}`, adminApi);
};
export {
  createOrder,
  getOrder,
  updateOrderStatus,
  getOrdersByUserId,
  deleteOrder,
  fetchAllOrders,
  fetchOrdersByBranch,
};
