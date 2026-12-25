import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import orderReducer, { fetchOrdersThunk, updateAdminOrderStatusThunk, deleteAdminOrderThunk } from "../../../src/store/slices/orderSlice";
import rootStore from "../../../src/store/store";
import { logout, setUser } from "../../../src/store/slices/userSlice";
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
const open = (initial = "/orders/user/7", withAdminCache = false) => {
  const store = configureStore({ reducer: {
    orders: orderReducer, user: () => ({ currentUser: { userId: "7" } }),
  } });
  if (withAdminCache) {
    const query = { role: "SUPER_ADMIN", branchId: null };
    store.dispatch(fetchOrdersThunk.pending("admin-list", query));
    store.dispatch(fetchOrdersThunk.fulfilled([
      { ...order("CONFIRMED"), customerId: entity("8"), customerName: "Khách hàng khác" },
    ], "admin-list", query));
  }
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

  it("does not display staff-cached orders while the customer history is pending or after an empty result", async () => {
    const list = deferred<ReturnType<typeof reply<OrderDto[]>>>();
    boundary.list.mockReturnValue(list.promise);
    open("/orders/user/7", true);
    expect(screen.queryByRole("button", { name: "Xem đơn ORD-000009" })).not.toBeInTheDocument();
    expect(screen.getByText("Đang tải đơn hàng")).toBeVisible();
    await act(async () => { list.resolve(reply([])); });
    expect(screen.getByText("Chưa có đơn hàng")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Xem đơn ORD-000009" })).not.toBeInTheDocument();
  });

  it("does not retain staff-cached detail when its customer request fails", async () => {
    boundary.detail.mockRejectedValue(new Error("This order is not owned by this customer"));
    open("/orders/details/9", true);
    expect(await screen.findByRole("button", { name: "Thử tải lại đơn hàng" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Đơn hàng ORD-000009" })).not.toBeInTheDocument();
    expect(screen.queryByText("Khách hàng khác")).not.toBeInTheDocument();
    expect(screen.getByText("Chưa tải được chi tiết đơn hàng")).toBeVisible();
  });

  it.each(["update", "delete", "failure"])("ignores a late admin %s after switching to customer history", async outcome => {
    const list = deferred<ReturnType<typeof reply<OrderDto[]>>>();
    boundary.list.mockReturnValue(list.promise);
    const store = open("/orders/user/7", true);
    await act(async () => list.resolve(reply([order("CONFIRMED")])));
    const command = { orderId: "9", updatedData: { status: "CANCELLED" as const } };
    await act(async () => {
      if (outcome === "update") store.dispatch(updateAdminOrderStatusThunk.fulfilled({ ...order("CANCELLED"), customerId: entity("88") }, "late-admin", command));
      else if (outcome === "delete") store.dispatch(deleteAdminOrderThunk.fulfilled("9", "late-admin", "9"));
      else store.dispatch(updateAdminOrderStatusThunk.rejected(new Error("Staff failure"), "late-admin", command, "Staff failure"));
    });
    expect(screen.getByRole("button", { name: "Xem đơn ORD-000009" })).toBeVisible();
    expect(within(screen.getByRole("article")).getByText("Đã xác nhận")).toBeVisible();
    expect(store.getState().orders.orders[0].customerId).toBe("7");
    expect(store.getState().orders.error).toBeNull();
  });
});

describe("order mutations after a customer session resets the shared cache", () => {
  const customer = {
    userId: entity("7"), customerId: entity("7"), accountId: entity("17"),
    token: "synthetic-customer-token", email: "customer@example.test", userRole: { name: "CUSTOMER" },
  };
  const command = { orderId: "9", updatedData: { status: "CANCELLED" as const } };
  beforeEach(() => { rootStore.dispatch(logout()); });
  afterEach(() => { rootStore.dispatch(logout()); });

  it.each(["update", "delete", "failure"])("ignores an admin %s that arrives after customer login and before a customer read", outcome => {
    if (outcome === "delete") rootStore.dispatch(deleteAdminOrderThunk.pending("admin-before-login", "9"));
    else rootStore.dispatch(updateAdminOrderStatusThunk.pending("admin-before-login", command));
    rootStore.dispatch(setUser(customer));
    expect(rootStore.getState().orders.cacheScope).toBeNull();
    if (outcome === "update") rootStore.dispatch(updateAdminOrderStatusThunk.fulfilled({ ...order("CANCELLED"), customerId: entity("88") }, "admin-before-login", command));
    else if (outcome === "delete") rootStore.dispatch(deleteAdminOrderThunk.fulfilled("9", "admin-before-login", "9"));
    else rootStore.dispatch(updateAdminOrderStatusThunk.rejected(new Error("Staff failure"), "admin-before-login", command, "Staff failure"));
    expect(rootStore.getState().orders).toMatchObject({ orders: [], cacheScope: null, status: "idle", error: null });
  });

  it("does not show staff detail received between customer login and a rejected detail read", async () => {
    rootStore.dispatch(updateAdminOrderStatusThunk.pending("admin-before-login", command));
    rootStore.dispatch(setUser(customer));
    rootStore.dispatch(updateAdminOrderStatusThunk.fulfilled({
      ...order("CONFIRMED"), customerId: entity("88"), customerName: "Khách hàng nội bộ khác",
    }, "admin-before-login", command));
    boundary.detail.mockRejectedValue(new Error("This order is not owned by this customer"));
    render(<Provider store={rootStore}><MemoryRouter initialEntries={["/orders/details/9"]}><Routes>
      <Route path="/orders/details/:orderId" element={<OrderDetailsPage />} />
    </Routes></MemoryRouter></Provider>);
    expect(await screen.findByRole("button", { name: "Thử tải lại đơn hàng" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Đơn hàng ORD-000009" })).not.toBeInTheDocument();
    expect(screen.queryByText("Khách hàng nội bộ khác")).not.toBeInTheDocument();
  });

});
