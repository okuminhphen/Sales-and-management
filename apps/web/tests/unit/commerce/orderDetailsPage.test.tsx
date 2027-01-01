import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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
  status: "PENDING",
  customerName: "Nguyễn An",
  customerEmail: null,
  customerPhone: "0900000000", paymentMode: null, pickupDueAt: null,
  shipment: null,
  ordersDetails: [{
    id: "10",
    orderId: "9",
    productId: "11",
    skuSnapshot: "SKU-1",
    productName: "Áo linen",
    choices: [{ code: "size", label: "Cỡ", value: "M" }],
    productImage: null,
    quantity: 1,
    priceAtOrder: "150000.0000",
    discountAmount: "0.0000",
    totalPrice: "150000.0000",
  }],
};

vi.mock("react-router-dom", () => ({
  useNavigate: () => mockNavigate,
  useParams: () => ({ orderId: "9" }),
}));
vi.mock("../../../src/store/hooks", () => ({
  useAppDispatch: () => mockDispatch,
  useAppSelector: (selector: (state: unknown) => unknown) =>
    selector({ orders: { orders: [order], status: "succeeded", error: null } }),
}));
vi.mock("../../../src/store/slices/orderSlice", () => ({
  fetchOrderDetailThunk: vi.fn((id) => ({ type: "orders/fetch-detail", payload: id })),
}));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn() } }));

import OrderDetailsPage from "../../../src/components/OrderDetailsPage/OrderDetailsPage";

describe("OrderDetailsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDispatch.mockReturnValue({ unwrap: vi.fn().mockResolvedValue(order) });
  });

  it("renders the V2 order without offering staff-only customer cancellation", async () => {
    const { container } = render(<OrderDetailsPage />);

    expect(screen.getByRole("heading", { name: "Đơn hàng ORD-000009" })).toBeInTheDocument();
    expect(screen.getByText("Áo linen")).toBeInTheDocument();
    expect(container.querySelector('img[src=""]')).not.toBeInTheDocument();

    expect(screen.queryByRole("button", { name: "Hủy đơn hàng" })).not.toBeInTheDocument();
    await waitFor(() => expect(mockDispatch).toHaveBeenCalledTimes(1));
  });

  it("tells what happens next with an order paid at the counter, and sends nobody to VNPay", () => {
    Object.assign(order, { paymentMode: "cash_pickup", status: "PENDING", channel: "online" });
    render(<OrderDetailsPage />);
    expect(screen.getByText("Tiền mặt khi nhận hàng")).toBeVisible();
    expect(screen.getByText(/Cửa hàng sẽ xem và xác nhận đơn này\. Bạn trả .* tại quầy/)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Kiểm tra thanh toán" })).not.toBeInTheDocument();
  });

  it("does not call a customer to the shop while the order has a problem", () => {
    Object.assign(order, { paymentMode: "vnpay", status: "CONFIRMED", fulfillmentStatus: "exception", fulfillmentType: "store_pickup", channel: "online", pickupDueAt: "2026-12-28T02:00:00Z" });
    render(<OrderDetailsPage />);
    expect(screen.getByText(/bạn chưa thể đến lấy hàng/)).toBeVisible();
    expect(screen.queryByText("Đến lấy trước")).not.toBeInTheDocument();
  });

  it("does not nest a <main> landmark and returns directly to the customer orders list (FE-33, HYP-11)", () => {
    const { container } = render(<OrderDetailsPage />);

    expect(container.querySelector("main")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Quay lại/ }));
    expect(mockNavigate).toHaveBeenCalledWith("/orders/user/3");
  });
});
