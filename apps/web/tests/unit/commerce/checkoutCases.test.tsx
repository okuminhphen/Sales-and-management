import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import PaymentPage from "../../../src/components/PaymentPage/PaymentPage";

const mocks = vi.hoisted(() => ({ dispatch: vi.fn(), navigate: vi.fn(), branches: vi.fn(), capabilities: vi.fn(), payment: vi.fn(), createOrder: vi.fn((payload: unknown) => ({ type: "order/create", payload })),
  state: { cart: { cartItems: [{ id: "1", productId: "11", productVariantId: "22", name: "Áo", price: "0.1001", quantity: 3, images: [] as string[], catalogActive: true }], status: "ready", error: null as string | null }, user: { currentUser: { userId: "7" } } } }));
vi.mock("../../../src/store/hooks", () => ({ useAppDispatch: () => mocks.dispatch, useAppSelector: (select: (value: typeof mocks.state) => unknown) => select(mocks.state) }));
vi.mock("react-router-dom", () => ({ useNavigate: () => mocks.navigate }));
vi.mock("../../../src/services/branchService", () => ({ getPickupBranches: mocks.branches }));
vi.mock("../../../src/services/paymentService", () => ({ getPaymentCapabilities: mocks.capabilities, creatPayment: mocks.payment, getOrderPaymentStatus: vi.fn() }));
vi.mock("../../../src/store/slices/orderSlice", () => ({ createOrderThunk: mocks.createOrder }));
const fill = async () => {
  fireEvent.change(screen.getByLabelText(/Họ và tên/), { target: { value: "Nguyễn An" } });
  fireEvent.change(screen.getByLabelText(/Số điện thoại/), { target: { value: "0901234567" } });
  const branch = await screen.findByLabelText(/Điểm nhận hàng/);
  await waitFor(() => expect(branch).not.toBeDisabled());
  fireEvent.change(branch, { target: { value: "2" } });
};
beforeEach(() => {
  vi.resetAllMocks(); sessionStorage.clear();
  Object.assign(mocks.state.cart, { status: "ready", error: null });
  Object.assign(mocks.state.cart.cartItems[0], { price: "0.1001", quantity: 3, catalogActive: true, images: [] });
  mocks.branches.mockResolvedValue([{ id: "2", name: "Chi nhánh A", address: "Địa chỉ" }]);
  mocks.capabilities.mockResolvedValue({ vnPayEnabled: true, payAtPickupEnabled: false });
  mocks.payment.mockRejectedValue(new Error("provider unavailable"));
  mocks.dispatch.mockReturnValue({ unwrap: async () => ({ DT: { orderId: "9" } }) });
});
it("PAY01 displays exact decimal line and subtotal values", () => {
  render(<PaymentPage />);
  expect(screen.getAllByText("0,3003 ₫")).toHaveLength(2);
});
it("PAY01 does not lose significant digits in large checkout totals", () => {
  mocks.state.cart.cartItems[0].price = "999999999999999.9999"; mocks.state.cart.cartItems[0].quantity = 99;
  render(<PaymentPage />);
  expect(screen.getAllByText("98.999.999.999.999.999,9901 ₫")).toHaveLength(2);
});
it("PAY02 retries branch loading without losing the recipient or voucher", async () => {
  mocks.branches.mockRejectedValueOnce(new Error("offline")); render(<PaymentPage />);
  fireEvent.change(screen.getByLabelText(/Họ và tên/), { target: { value: "Nguyễn An" } });
  fireEvent.change(screen.getByLabelText("Mã giảm giá"), { target: { value: "SALE" } });
  fireEvent.click(await screen.findByRole("button", { name: "Thử tải lại điểm nhận" }));
  expect(await screen.findByRole("option", { name: /Chi nhánh A/ })).toBeInTheDocument();
  expect(screen.getByLabelText(/Họ và tên/)).toHaveValue("Nguyễn An");
  expect(screen.getByLabelText("Mã giảm giá")).toHaveValue("SALE");
  expect(mocks.createOrder).not.toHaveBeenCalled();
});
it("PAY02 retries a failed capabilities read before enabling checkout", async () => {
  mocks.capabilities.mockRejectedValueOnce(new Error("offline")); render(<PaymentPage />);
  expect(screen.getByRole("button", { name: "Tiếp tục tới VNPay" })).toBeDisabled();
  fireEvent.click(await screen.findByRole("button", { name: "Thử kiểm tra lại VNPay" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Tiếp tục tới VNPay" })).toBeEnabled());
  expect(mocks.createOrder).not.toHaveBeenCalled();
});
it("PAY03 blocks an invalid selected pickup branch before creating a durable intent", async () => {
  render(<PaymentPage />); await fill();
  fireEvent.change(screen.getByLabelText(/Điểm nhận hàng/), { target: { value: "999" } });
  fireEvent.submit(screen.getByRole("button", { name: "Tiếp tục tới VNPay" }).closest("form")!);
  expect(mocks.createOrder).not.toHaveBeenCalled();
  expect(sessionStorage.length).toBe(0);
});
it("PAY04 submits a single checkout while its acknowledgement is pending", async () => {
  let finish!: (value: unknown) => void;
  mocks.dispatch.mockReturnValue({ unwrap: () => new Promise(resolve => { finish = resolve; }) });
  render(<PaymentPage />); await fill();
  const form = screen.getByRole("button", { name: "Tiếp tục tới VNPay" }).closest("form")!;
  fireEvent.submit(form); fireEvent.submit(form);
  expect(mocks.createOrder).toHaveBeenCalledTimes(1);
  await act(async () => finish({ DT: { orderId: "9" } }));
  expect(await screen.findByRole("alert")).toHaveTextContent(/không tạo thêm đơn/);
});
it("PAY03 blocks checkout while the cart has not synchronized", async () => {
  mocks.state.cart.status = "loading"; render(<PaymentPage />); await fill();
  fireEvent.submit(screen.getByRole("button", { name: "Tiếp tục tới VNPay" }).closest("form")!);
  expect(mocks.createOrder).not.toHaveBeenCalled();
});
