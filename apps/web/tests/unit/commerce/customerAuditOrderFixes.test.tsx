import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
const api = vi.hoisted(() => ({ navigate: vi.fn(), branches: vi.fn(), dispatch: vi.fn(), id: "9" }));
const order = { id: "9", code: "ORD-9", branchId: "2", channel: "online", fulfillmentType: "store_pickup", fulfillmentStatus: "unfulfilled", orderDate: "2026-10-23T00:00:00Z", totalPrice: "100000.0000", subtotalAmount: "100000.0000", discountAmount: "0.0000", shippingFee: "0.0000", status: "PENDING", customerName: "Khách thử nghiệm", customerPhone: "0901234567", paymentMode: null, pickupDueAt: null, ordersDetails: [], shipment: null };
vi.mock("react-router-dom", () => ({ useNavigate: () => api.navigate, useParams: () => ({ orderId: api.id }) }));
vi.mock("../../../src/store/hooks", () => ({ useAppDispatch: () => api.dispatch, useAppSelector: (select: (value: unknown) => unknown) => select({ orders: { orders: [order], status: "succeeded", error: null, cacheScope: "customer" } }) }));
vi.mock("../../../src/services/branchService", () => ({ getPickupBranches: api.branches }));
vi.mock("../../../src/store/slices/orderSlice", () => ({ fetchOrderDetailThunk: (id: string) => ({ type: "detail", payload: id }), fetchOrdersUserThunk: () => ({ type: "list" }), updateOrderStatusThunk: vi.fn() }));
import OrderDetailsPage from "../../../src/components/OrderDetailsPage/OrderDetailsPage";
import OrdersPage from "../../../src/components/OrdersPage/OrdersPage";
beforeEach(() => {
  vi.clearAllMocks(); api.id = "9";
  api.branches.mockResolvedValue([{ id: "2", name: "Cửa hàng Quận 1", address: "12 Lê Lợi" }]);
});
it("shows the current pickup name/address and an order payment recovery link", async () => {
  render(<OrderDetailsPage />);
  expect(await screen.findByText("Cửa hàng Quận 1")).toBeInTheDocument();
  expect(screen.getByText("12 Lê Lợi")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Kiểm tra thanh toán" }));
  expect(api.navigate).toHaveBeenCalledWith("/payment-status?orderId=9");
});
it("retains the order and retries an unavailable pickup lookup", async () => {
  api.branches.mockRejectedValueOnce(new Error("offline"));
  render(<OrderDetailsPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Tải lại điểm nhận" }));
  expect(await screen.findByText("Cửa hàng Quận 1")).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Đơn hàng ORD-9" })).toBeInTheDocument();
});
it("gives a truthful fallback when the branch is no longer publicly listed", async () => {
  api.branches.mockResolvedValue([]); render(<OrderDetailsPage />);
  expect(await screen.findByText(/Điểm nhận #2 hiện không có trong danh sách/)).toBeInTheDocument();
  expect(screen.queryByText("Cửa hàng Quận 1")).not.toBeInTheDocument();
});
it("offers a payment status path from order history without checkout recovery storage", async () => {
  sessionStorage.clear(); render(<OrdersPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Kiểm tra thanh toán đơn ORD-9" }));
  expect(api.navigate).toHaveBeenCalledWith("/payment-status?orderId=9");
});
