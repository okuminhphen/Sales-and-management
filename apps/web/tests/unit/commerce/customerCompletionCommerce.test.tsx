import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import orderReducer from "../../../src/store/slices/orderSlice";
import OrderDetailsPage from "../../../src/components/OrderDetailsPage/OrderDetailsPage";
import OrdersPage from "../../../src/components/OrdersPage/OrdersPage";
import { parseV2EntityId, parseV2Money } from "../../../src/services/database-v2.contract";
import type { OrderDto } from "../../../src/types/order";

const boundary = vi.hoisted(() => ({ list: vi.fn(), detail: vi.fn() }));
vi.mock("../../../src/services/orderService", async importOriginal => ({
  ...await importOriginal<typeof import("../../../src/services/orderService")>(),
  getOrdersByUserId: boundary.list, getOrder: boundary.detail,
}));

const entity = (id: string) => parseV2EntityId(id)!;
const money = (value: string) => parseV2Money(value)!;
const order = (status: OrderDto["status"]): OrderDto => ({
  id: entity("9"), code: "ORD-000009", customerId: entity("7"), branchId: entity("2"),
  channel: "online", fulfillmentType: "store_pickup", fulfillmentStatus: "preparing",
  orderDate: "2026-10-22T08:30:00.000Z", totalPrice: money("150000.0000"),
  subtotalAmount: money("150000.0000"), discountAmount: money("0.0000"), shippingFee: money("0.0000"),
  status, customerName: "Nguyễn An", customerEmail: null, customerPhone: "0900000000", paymentMode: null, pickupDueAt: null,
  shipment: null, ordersDetails: [{
    id: entity("10"), orderId: entity("9"), productId: entity("11"), skuSnapshot: "SKU-11",
    productName: "Áo linen", choices: [{ code: "size", label: "Cỡ", value: "M" }], productImage: null, quantity: 1,
    priceAtOrder: money("150000.0000"), discountAmount: money("0.0000"), totalPrice: money("150000.0000"),
  }],
});
const reply = <T,>(value: T) => ({ data: { EC: 0, DT: value } });
const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((accept, fail) => { resolve = accept; reject = fail; });
  return { promise, resolve, reject };
};
function Navigation() {
  const navigate = useNavigate();
  return <>
    <button onClick={() => navigate("/orders/details/9")}>Mở chi tiết</button>
    <button onClick={() => navigate("/orders/user/7")}>Mở lịch sử</button>
  </>;
}
const open = (initial = "/orders/user/7") => {
  const store = configureStore({ reducer: {
    orders: orderReducer, user: () => ({ currentUser: { userId: "7" } }),
  } });
  render(<Provider store={store}><MemoryRouter initialEntries={[initial]}><Navigation /><Routes>
    <Route path="/orders/user/:userId" element={<OrdersPage />} />
    <Route path="/orders/details/:orderId" element={<OrderDetailsPage />} />
  </Routes></MemoryRouter></Provider>);
  return store;
};

beforeEach(() => { boundary.list.mockReset(); boundary.detail.mockReset(); });

describe("customer order route read ownership", () => {
  it("keeps detail loading when the abandoned history read succeeds before the requested detail", async () => {
    const list = deferred<ReturnType<typeof reply<OrderDto[]>>>();
    const detail = deferred<ReturnType<typeof reply<OrderDto>>>();
    boundary.list.mockReturnValue(list.promise); boundary.detail.mockReturnValue(detail.promise);
    open();
    fireEvent.click(screen.getByRole("button", { name: "Mở chi tiết" }));
    expect(screen.getByText("Đang tải chi tiết đơn")).toBeVisible();
    await act(async () => { list.resolve(reply([])); });
    expect(screen.queryByText("Không tìm thấy đơn hàng")).not.toBeInTheDocument();
    expect(screen.getByText("Đang tải chi tiết đơn")).toBeVisible();
    await act(async () => { detail.resolve(reply(order("CONFIRMED"))); });
    expect(screen.getByRole("heading", { name: "Đơn hàng ORD-000009" })).toBeVisible();
  });

  it("does not replace freshly loaded detail with an older list snapshot", async () => {
    const list = deferred<ReturnType<typeof reply<OrderDto[]>>>();
    boundary.list.mockReturnValue(list.promise); boundary.detail.mockResolvedValue(reply(order("CONFIRMED")));
    open();
    fireEvent.click(screen.getByRole("button", { name: "Mở chi tiết" }));
    expect(await screen.findByText("Đã xác nhận")).toBeVisible();
    await act(async () => { list.resolve(reply([order("PENDING")])); });
    expect(screen.getByText("Đã xác nhận")).toBeVisible();
    expect(screen.queryByText("Chờ xác nhận")).not.toBeInTheDocument();
  });

  it("keeps the new history readable when the abandoned detail read fails", async () => {
    const detail = deferred<ReturnType<typeof reply<OrderDto>>>();
    boundary.detail.mockReturnValue(detail.promise); boundary.list.mockResolvedValue(reply([order("CONFIRMED")]));
    open("/orders/details/9");
    fireEvent.click(screen.getByRole("button", { name: "Mở lịch sử" }));
    expect(await screen.findByRole("button", { name: "Xem đơn ORD-000009" })).toBeVisible();
    await act(async () => { detail.reject(new Error("Abandoned detail unavailable")); });
    expect(screen.getByRole("button", { name: "Xem đơn ORD-000009" })).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("does not replace the new history snapshot with an older detail", async () => {
    const detail = deferred<ReturnType<typeof reply<OrderDto>>>();
    boundary.detail.mockReturnValue(detail.promise); boundary.list.mockResolvedValue(reply([order("CONFIRMED")]));
    open("/orders/details/9");
    fireEvent.click(screen.getByRole("button", { name: "Mở lịch sử" }));
    expect(await screen.findByRole("article")).toBeVisible();
    await act(async () => { detail.resolve(reply(order("PENDING"))); });
    expect(within(screen.getByRole("article")).getByText("Đã xác nhận")).toBeVisible();
  });

  it("says so when the detail of an order cannot be read", async () => {
    boundary.detail.mockRejectedValue(new Error("This order is not owned by this customer"));
    open("/orders/details/9");
    expect(await screen.findByRole("button", { name: "Thử tải lại đơn hàng" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Đơn hàng ORD-000009" })).not.toBeInTheDocument();
    expect(screen.getByText("Chưa tải được chi tiết đơn hàng")).toBeVisible();
  });
});
