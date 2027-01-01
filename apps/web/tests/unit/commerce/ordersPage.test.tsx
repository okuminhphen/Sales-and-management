import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockDispatch = vi.fn();
const mockNavigate = vi.fn();

const order = {
  id: "9",
  code: "ORD-000009",
  customerId: "3",
  branchId: "2",
  channel: "online",
  fulfillmentType: "store_pickup",
  fulfillmentStatus: "preparing",
  orderDate: "2026-09-29T08:30:00.000Z",
  totalPrice: "150000.0000",
  subtotalAmount: "150000.0000",
  discountAmount: "0.0000",
  shippingFee: "0.0000",
  status: "CONFIRMED",
  customerName: "Nguyễn An",
  customerEmail: null,
  customerPhone: "0900000000", paymentMode: null, pickupDueAt: null,
  shipment: null,
  ordersDetails: [],
};

vi.mock("react-router-dom", () => ({ useNavigate: () => mockNavigate }));
vi.mock("../../../src/store/hooks", () => ({
  useAppDispatch: () => mockDispatch,
  useAppSelector: (selector: (state: unknown) => unknown) =>
    selector({ orders: { orders: [order], status: "succeeded", error: null } }),
}));
vi.mock("../../../src/store/slices/orderSlice", () => ({
  fetchOrdersUserThunk: vi.fn(() => ({ type: "orders/fetch" })),
}));

import OrdersPage from "../../../src/components/OrdersPage/OrdersPage";

describe("OrdersPage", () => {
  beforeEach(() => vi.clearAllMocks());

  it("renders typed status, locale-safe money and navigates to detail", async () => {
    render(<OrdersPage />);

    expect(screen.getByRole("heading", { name: "Đơn hàng của tôi" })).toBeInTheDocument();
    const orderCard = await screen.findByRole("article");
    expect(within(orderCard).getByText("Đã xác nhận")).toBeInTheDocument();
    expect(within(orderCard).getByText("150.000 ₫")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Xem đơn ORD-000009" }));
    expect(mockNavigate).toHaveBeenCalledWith("/orders/details/9");
  });

  it.each(["cash_pickup", "none"] as const)("hides the payment check button for %s orders", async (paymentMode) => {
    Object.assign(order, { paymentMode, channel: "online" });
    render(<OrdersPage />);
    await screen.findByRole("article");
    expect(screen.queryByRole("button", { name: /Kiểm tra thanh toán/ })).not.toBeInTheDocument();
  });

  it("shows the payment check button for online vnpay orders", async () => {
    Object.assign(order, { paymentMode: "vnpay", channel: "online" });
    render(<OrdersPage />);
    await screen.findByRole("article");
    expect(screen.getByRole("button", { name: "Kiểm tra thanh toán đơn ORD-000009" })).toBeVisible();
  });
});
