import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import cartReducer, { fetchCart } from "../../../src/store/slices/cartSlice";
import orderReducer, { fetchOrderDetailThunk } from "../../../src/store/slices/orderSlice";
import PaymentPage from "../../../src/components/PaymentPage/PaymentPage";
import OrderDetailsPage from "../../../src/components/OrderDetailsPage/OrderDetailsPage";
import { parseV2EntityId, parseV2Money } from "../../../src/services/database-v2.contract";
import { saveCheckoutRecovery } from "../../../src/utils/checkoutRecovery";
import type { OrderDto } from "../../../src/types/order";

const boundary = vi.hoisted(() => ({
  readCart: vi.fn(), getOrder: vi.fn(), createOrder: vi.fn(), payment: vi.fn(),
  paymentStatus: vi.fn(), branches: vi.fn(),
}));
vi.mock("../../../src/services/cartRead", () => ({ readCompleteCart: boundary.readCart }));
vi.mock("../../../src/services/branchService", () => ({ getPickupBranches: boundary.branches }));
vi.mock("../../../src/services/paymentService", () => ({ creatPayment: boundary.payment, getOrderPaymentStatus: boundary.paymentStatus }));
vi.mock("../../../src/services/checkoutService", async importOriginal => ({
  ...await importOriginal<object>(), placeOrder: boundary.createOrder, readQuote: () => new Promise(() => undefined),
}));
vi.mock("../../../src/services/orderService", async importOriginal => ({
  ...await importOriginal<typeof import("../../../src/services/orderService")>(),
  getOrder: boundary.getOrder,
}));

const cartItem = {
  id: "10", productId: "11", productVariantId: "22", quantity: 2,
  price: "150000.0000", name: "Áo linen", images: [], choices: [{ code: "size", label: "Cỡ", value: "M" }], catalogActive: true,
};
const entity = (id: string) => parseV2EntityId(id)!;
const money = (value: string) => parseV2Money(value)!;
const order: OrderDto = {
  id: entity("9"), code: "ORD-000009", customerId: entity("7"), branchId: entity("2"),
  channel: "online", fulfillmentType: "store_pickup", fulfillmentStatus: "preparing",
  orderDate: "2026-10-22T08:30:00.000Z", totalPrice: money("150000.0000"),
  subtotalAmount: money("150000.0000"), discountAmount: money("0.0000"), shippingFee: money("0.0000"),
  status: "PENDING", customerName: "Nguyễn An", customerEmail: null, customerPhone: "0900000000", paymentMode: null, pickupDueAt: null,
  shipment: null, ordersDetails: [{
    id: entity("10"), orderId: entity("9"), productId: entity("11"), skuSnapshot: "SKU-11",
    productName: "Áo linen", choices: [{ code: "size", label: "Cỡ", value: "M" }], productImage: null, quantity: 1,
    priceAtOrder: money("150000.0000"), discountAmount: money("0.0000"), totalPrice: money("150000.0000"),
  }],
};
const createStore = () => configureStore({ reducer: {
  cart: cartReducer, orders: orderReducer, user: () => ({ currentUser: { userId: "7" } }),
} });
const open = (store: ReturnType<typeof createStore>, route = "/payment") => render(
  <Provider store={store}><MemoryRouter initialEntries={[route]}><Routes>
    <Route path="/payment" element={<PaymentPage />} />
    <Route path="/orders/details/:orderId" element={<OrderDetailsPage />} />
  </Routes></MemoryRouter></Provider>,
);
const failCart = (store: ReturnType<typeof createStore>) => {
  store.dispatch(fetchCart.pending("cart-read", undefined));
  store.dispatch(fetchCart.rejected(new Error("offline"), "cart-read", undefined, "Lỗi khi lấy giỏ hàng!"));
};

beforeEach(() => {
  vi.clearAllMocks(); sessionStorage.clear(); localStorage.clear();
  boundary.readCart.mockResolvedValue([cartItem]);
  boundary.branches.mockResolvedValue([{ id: "2", name: "Điểm nhận Quận 1", address: "1 Lê Lợi", type: "branch" }]);
  boundary.getOrder.mockResolvedValue({ data: { EC: 0, DT: order } });
});

describe("customer checkout read recovery", () => {
  it("does not call a pending cart an empty cart and reveals products when the read settles", async () => {
    const store = createStore(); store.dispatch(fetchCart.pending("cart-read", undefined)); open(store);
    expect(screen.queryByText("Chưa có sản phẩm để đặt")).not.toBeInTheDocument();
    expect(screen.getByRole("status", { name: /giỏ/i })).toBeVisible();
    await act(async () => { store.dispatch(fetchCart.fulfilled([cartItem], "cart-read", undefined)); });
    expect(await screen.findByText("Áo linen")).toBeVisible();
    expect(boundary.createOrder).not.toHaveBeenCalled();
  });

  it("shows failed cart reads with a read-only retry rather than an empty checkout", async () => {
    const store = createStore(); failCart(store); open(store);
    expect(screen.queryByText("Chưa có sản phẩm để đặt")).not.toBeInTheDocument();
    expect(screen.getByRole("alert", { name: /giỏ/i })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /Thử.*giỏ/i }));
    expect(await screen.findByText("Áo linen")).toBeVisible();
    expect(boundary.createOrder).not.toHaveBeenCalled();
    expect(boundary.payment).not.toHaveBeenCalled();
  });

  it("calls a successfully read empty cart empty", async () => {
    const store = createStore(); store.dispatch(fetchCart.pending("cart-read", undefined));
    store.dispatch(fetchCart.fulfilled([], "cart-read", undefined));
    boundary.readCart.mockResolvedValueOnce([]);
    open(store);
    expect(await screen.findByText("Chưa có sản phẩm để đặt")).toBeVisible();
    expect(boundary.createOrder).not.toHaveBeenCalled();
  });

  it("preserves checkout input while retrying a failed cart read with cached rows", async () => {
    const store = createStore(); store.dispatch(fetchCart.pending("initial", undefined));
    store.dispatch(fetchCart.fulfilled([cartItem], "initial", undefined)); open(store);
    fireEvent.change(screen.getByLabelText(/Họ và tên/), { target: { value: "Nguyễn An" } });
    fireEvent.change(screen.getByLabelText(/Số điện thoại/), { target: { value: "0900000000" } });
    fireEvent.change(screen.getByLabelText("Mã giảm giá"), { target: { value: "WELCOME" } });
    await waitFor(() => expect(store.getState().cart.status).toBe("ready"));
    await act(async () => { failCart(store); });
    fireEvent.click(screen.getByRole("button", { name: /Thử.*giỏ/i }));
    await waitFor(() => expect(store.getState().cart.status).toBe("ready"));
    expect(screen.getByLabelText(/Họ và tên/)).toHaveValue("Nguyễn An");
    expect(screen.getByLabelText(/Số điện thoại/)).toHaveValue("0900000000");
    expect(screen.getByLabelText("Mã giảm giá")).toHaveValue("WELCOME");
    expect(boundary.createOrder).not.toHaveBeenCalled();
  });

  it("keeps the existing order available even when the current cart is empty and its read failed", async () => {
    const recovery = { checkoutKey: "checkout:old", paymentKey: "payment:old", orderId: "9", createdAt: Date.now() };
    saveCheckoutRecovery("7", recovery);
    const store = createStore(); failCart(store); open(store);
    expect(await screen.findByRole("button", { name: "Tiếp tục thanh toán đơn cũ" })).toBeEnabled();
    expect(sessionStorage.getItem("checkout-recovery:7")).toBe(JSON.stringify(recovery));
    expect(screen.queryByText("Chưa có sản phẩm để đặt")).not.toBeInTheDocument();
    expect(boundary.createOrder).not.toHaveBeenCalled();
  });

  it("refreshes a cached cart from the server when opening checkout", async () => {
    const store = createStore();
    store.dispatch(fetchCart.pending("cached", undefined));
    store.dispatch(fetchCart.fulfilled([cartItem], "cached", undefined));
    boundary.readCart.mockResolvedValueOnce([{ ...cartItem, name: "Quần tây mới" }]);
    open(store);
    expect(await screen.findByText("Quần tây mới")).toBeVisible();
    expect(boundary.readCart).toHaveBeenCalledTimes(1);
  });

  it("refreshes the cart after confirming a previous order was already settled", async () => {
    const recovery = { checkoutKey: "checkout:old", paymentKey: "payment:old", orderId: "9", createdAt: Date.now() };
    saveCheckoutRecovery("7", recovery);
    boundary.paymentStatus.mockResolvedValueOnce({
      data: { EC: 0, DT: { orderId: "9", paymentStatus: "paid", totalAmount: "150000.0000", amountPaid: "150000.0000", recovery: { action: "none" } } },
    });
    boundary.readCart.mockResolvedValueOnce([{ ...cartItem, name: "Áo sau thanh toán" }]);
    const store = createStore();
    open(store);
    fireEvent.click(await screen.findByRole("button", { name: /Kiểm tra để đặt mới/ }));
    expect(await screen.findByText("Áo sau thanh toán")).toBeVisible();
    expect(sessionStorage.getItem("checkout-recovery:7")).toBeNull();
    expect(boundary.readCart).toHaveBeenCalledTimes(1);
  });
});

describe("customer order detail read recovery", () => {
  it("distinguishes an unsuccessful read from a nonexistent order and retries to the requested order", async () => {
    boundary.getOrder.mockRejectedValueOnce(new Error("offline"));
    const store = createStore(); open(store, "/orders/details/9");
    await waitFor(() => expect(store.getState().orders.status).toBe("failed"));
    expect(screen.queryByText("Không tìm thấy đơn hàng")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Thử.*đơn/i }));
    expect(await screen.findByRole("heading", { name: "Đơn hàng ORD-000009" })).toBeVisible();
    expect(boundary.getOrder).toHaveBeenLastCalledWith("9");
    expect(boundary.createOrder).not.toHaveBeenCalled();
  });

  it("retains cached details with a visible refresh failure and lets the customer retry", async () => {
    const store = createStore(); store.dispatch(fetchOrderDetailThunk.pending("cached", "9"));
    store.dispatch(fetchOrderDetailThunk.fulfilled(order, "cached", "9"));
    boundary.getOrder.mockRejectedValueOnce(new Error("offline")); open(store, "/orders/details/9");
    await waitFor(() => expect(store.getState().orders.status).toBe("failed"));
    expect(screen.getByRole("heading", { name: "Đơn hàng ORD-000009" })).toBeVisible();
    expect(screen.getByRole("alert")).toHaveTextContent(/cập nhật|tải lại/i);
    fireEvent.click(screen.getByRole("button", { name: /Thử.*đơn/i }));
    await waitFor(() => expect(store.getState().orders.status).toBe("succeeded"));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText("Áo linen")).toBeVisible();
  });
});
