import { configureStore } from "@reduxjs/toolkit";
import { act, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const boundary = vi.hoisted(() => ({
  getOrder: vi.fn(),
  getOrdersByUserId: vi.fn(),
  getPickupBranches: vi.fn(),
}));
vi.mock("../../../src/services/orderService", () => ({
  getOrder: boundary.getOrder,
  getOrdersByUserId: boundary.getOrdersByUserId,
}));
vi.mock("../../../src/services/branchService", () => ({
  getPickupBranches: boundary.getPickupBranches,
}));

import OrderDetailsPage from "../../../src/components/OrderDetailsPage/OrderDetailsPage";
import OrdersPage from "../../../src/components/OrdersPage/OrdersPage";
import { parseV2EntityId, parseV2Money } from "../../../src/services/database-v2.contract";
import orderReducer from "../../../src/store/slices/orderSlice";
import userReducer, { setUser } from "../../../src/store/slices/userSlice";
import type { UserSession } from "../../../src/types/auth";
import type { OrderDto } from "../../../src/types/order";

const entity = (value: string) => parseV2EntityId(value)!;
const money = (value: string) => parseV2Money(value)!;

const makeOrder = (id: string, code: string): OrderDto => ({
  id: entity(id),
  code,
  customerId: entity("7"),
  branchId: entity("2"),
  channel: "online",
  fulfillmentType: "store_pickup",
  fulfillmentStatus: "preparing",
  orderDate: "2026-10-22T08:30:00.000Z",
  totalPrice: money("150000.0000"),
  subtotalAmount: money("150000.0000"),
  discountAmount: money("0.0000"),
  shippingFee: money("0.0000"),
  status: "CONFIRMED",
  customerName: "Nguyễn An",
  customerEmail: null,
  customerPhone: "0900000000",
  paymentMode: "cash_pickup",
  pickupDueAt: null,
  shipment: null,
  ordersDetails: [{
    id: entity("10"),
    orderId: entity(id),
    productId: entity("11"),
    skuSnapshot: "SKU-11",
    productName: "Áo linen",
    choices: [],
    productImage: null,
    quantity: 1,
    priceAtOrder: money("150000.0000"),
    discountAmount: money("0.0000"),
    totalPrice: money("150000.0000"),
  }],
});

const session: UserSession = {
  accountId: entity("9"),
  customerId: entity("7"),
  email: "an@example.test",
  fullname: "Nguyễn An",
  phone: "0900000000",
  token: "token-7",
  userId: entity("7"),
  username: "an",
  userRole: { name: "CUSTOMER" },
};

function NavButtons() {
  const navigate = useNavigate();
  return (
    <>
      <button onClick={() => navigate("/orders/details/10")} type="button">Mở đơn 10</button>
      <button onClick={() => navigate("/orders/user/7")} type="button">Mở danh sách đơn</button>
    </>
  );
}

const openAt = (initialPath: string) => {
  const store = configureStore({
    reducer: {
      orders: orderReducer,
      user: userReducer,
    },
  });
  store.dispatch(setUser(session));
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[initialPath]}>
        <NavButtons />
        <Routes>
          <Route path="/orders/details/:orderId" element={<OrderDetailsPage />} />
          <Route path="/orders/user/:userId" element={<OrdersPage />} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
  return store;
};

describe("order detail and list loading transitions (FE-14)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    boundary.getPickupBranches.mockResolvedValue([]);
  });

  it("shows loading instead of flashing 'Không tìm thấy đơn hàng' on initial idle render and route switch", async () => {
    let finishFirst!: (value: unknown) => void;
    let finishSecond!: (value: unknown) => void;
    boundary.getOrder
      .mockImplementationOnce(() => new Promise((resolve) => { finishFirst = resolve; }))
      .mockImplementationOnce(() => new Promise((resolve) => { finishSecond = resolve; }));

    openAt("/orders/details/9");

    expect(screen.getByRole("status", { name: "Đang tải chi tiết đơn" })).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText("Không tìm thấy đơn hàng")).not.toBeInTheDocument();

    await act(async () => finishFirst({ data: { EC: 0, DT: makeOrder("9", "ORD-000009") } }));
    expect(await screen.findByRole("heading", { name: "Đơn hàng ORD-000009" })).toBeVisible();

    act(() => { screen.getByRole("button", { name: "Mở đơn 10" }).click(); });
    expect(screen.getByRole("status", { name: "Đang tải chi tiết đơn" })).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText("Không tìm thấy đơn hàng")).not.toBeInTheDocument();

    await act(async () => finishSecond({ data: { EC: 0, DT: makeOrder("10", "ORD-000010") } }));
    expect(await screen.findByRole("heading", { name: "Đơn hàng ORD-000010" })).toBeVisible();
  });

  it("shows loading instead of flashing a stale 1-order list when navigating from OrderDetailsPage to OrdersPage", async () => {
    let finishList!: (value: unknown) => void;
    boundary.getOrder.mockResolvedValueOnce({ data: { EC: 0, DT: makeOrder("9", "ORD-000009") } });
    boundary.getOrdersByUserId.mockImplementationOnce(() => new Promise((resolve) => { finishList = resolve; }));

    openAt("/orders/details/9");
    expect(await screen.findByRole("heading", { name: "Đơn hàng ORD-000009" })).toBeVisible();

    act(() => { screen.getByRole("button", { name: "Mở danh sách đơn" }).click(); });
    expect(screen.getByRole("status", { name: "Đang tải đơn hàng" })).toBeVisible();
    expect(screen.queryByText("Chưa có đơn hàng")).not.toBeInTheDocument();
    expect(screen.queryByRole("article")).not.toBeInTheDocument();

    await act(async () => finishList({
      data: { EC: 0, DT: [makeOrder("9", "ORD-000009"), makeOrder("10", "ORD-000010")] },
    }));
    expect(await screen.findAllByRole("article")).toHaveLength(2);
  });
});
