import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ dispatch: vi.fn(), navigate: vi.fn(), quote: vi.fn(), capabilities: vi.fn(), payment: vi.fn(), status: vi.fn(), create: vi.fn(),
  state: { cart: { cartItems: [{ id: "1", productId: "11", productVariantId: "22", name: "Áo", price: "100000.0000", quantity: 1, images: [], catalogActive: true }], status: "ready", error: null }, user: { currentUser: { userId: "7" } } },
}));
vi.mock("../../../src/store/hooks", () => ({ useAppDispatch: () => api.dispatch, useAppSelector: (select: (value: typeof api.state) => unknown) => select(api.state) }));
vi.mock("react-router-dom", () => ({ useNavigate: () => api.navigate, useLocation: () => ({ search: "?orderId=9" }) }));
vi.mock("../../../src/services/checkoutService", async (original) => ({ ...await original<object>(), readQuote: api.quote, placeOrder: api.create }));
vi.mock("../../../src/services/paymentService", () => ({ getPaymentCapabilities: api.capabilities, creatPayment: api.payment, getOrderPaymentStatus: api.status }));
import PaymentPage from "../../../src/components/PaymentPage/PaymentPage";
import PaymentStatus from "../../../src/components/PaymentStatusPage/PaymentStatus";

const state = (paymentStatus = "unpaid", recovery: object = { action: "pay" }) => ({ data: { EC: 0, DT: { orderId: "9", paymentStatus, totalAmount: "100000.0000", amountPaid: "0.0000", recovery } } });
const fill = async () => {
  fireEvent.change(screen.getByLabelText(/Họ và tên/), { target: { value: "Nguyễn An" } });
  fireEvent.change(screen.getByLabelText(/Số điện thoại/), { target: { value: "0901234567" } });
  await screen.findByRole("option", { name: /Chi nhánh A/ });
  fireEvent.change(screen.getByLabelText(/Điểm nhận hàng/), { target: { value: "2" } });
  fireEvent.click(await screen.findByRole("radio", { name: /VNPay/ }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Đặt hàng và tới VNPay" })).toBeEnabled());
};
const submit = () => fireEvent.submit(document.querySelector("form")!);
beforeEach(() => {
  vi.resetAllMocks(); sessionStorage.clear(); localStorage.clear();
  api.quote.mockResolvedValue({ quoteToken: "token", expiresAt: "2099-01-01T00:00:00.000Z", items: [], subtotalAmount: "100000.0000", discountAmount: "0.0000",
    totalAmount: "100000.0000", paymentModes: ["cash_pickup", "vnpay"], branches: [{ id: "2", name: "Chi nhánh A", address: "Địa chỉ", missing: [] }] });
  api.capabilities.mockResolvedValue({ vnPayEnabled: true });
  api.create.mockResolvedValue({ id: "9", paymentMode: "vnpay" });
  api.status.mockResolvedValue(state());
  api.payment.mockRejectedValue(new Error("Lost response"));
});

describe("customer payment audit fixes", () => {
  it("finishes a server-confirmed zero-balance order without asking VNPay for payment", async () => {
    api.status.mockResolvedValue({ data: { EC: 0, DT: { orderId: "9", paymentStatus: "paid", totalAmount: "0.0000", amountPaid: "0.0000", recovery: { action: "none" } } } });
    render(<PaymentPage />); await fill(); submit();
    await waitFor(() => expect(api.navigate).toHaveBeenCalledWith("/payment-status?orderId=9"));
    expect(api.create).toHaveBeenCalledOnce();
    expect(api.payment).not.toHaveBeenCalled();
  });
  it("replaces a definitively failed payment key, rechecks status, and keeps the original order", async () => {
    api.payment.mockRejectedValueOnce({ response: { status: 409, data: { code: "PAYMENT_ATTEMPT_FAILED" } } });
    render(<PaymentPage />); await fill(); submit();
    await screen.findByRole("alert");
    const first = api.payment.mock.calls[0][0];
    submit(); await waitFor(() => expect(api.payment).toHaveBeenCalledTimes(2));
    expect(api.payment.mock.calls[1][0].orderId).toBe("9");
    expect(api.payment.mock.calls[1][0].requestKey).not.toBe(first.requestKey);
    expect(api.status).toHaveBeenCalledTimes(2);
    expect(api.create).toHaveBeenCalledOnce();
  });
  it("keeps the same key for an uncertain failed response", async () => {
    render(<PaymentPage />); await fill(); submit(); await screen.findByRole("alert");
    const first = api.payment.mock.calls[0][0];
    submit(); await waitFor(() => expect(api.payment).toHaveBeenCalledTimes(2));
    expect(api.payment.mock.calls[1][0]).toEqual(first);
  });
  it("blocks expired/uncertain pending payments using server recovery state", async () => {
    api.status.mockResolvedValue(state("pending", { action: "wait" }));
    render(<PaymentPage />); await fill(); submit();
    expect(await screen.findByRole("alert")).toHaveTextContent(/đối soát/);
    expect(api.payment).not.toHaveBeenCalled();
  });
  it("does not initiate payment after leaving while its status read is pending", async () => {
    let resolve!: (value: ReturnType<typeof state>) => void;
    api.status.mockReturnValue(new Promise(yes => { resolve = yes; }));
    const view = render(<PaymentPage />); await fill(); submit();
    await waitFor(() => expect(api.status).toHaveBeenCalled()); view.unmount();
    await act(async () => { resolve(state()); });
    expect(api.payment).not.toHaveBeenCalled();
  });
  it("recovers an unpaid order from its status page without the old tab or cart", async () => {
    render(<PaymentStatus />);
    const button = await screen.findByRole("button", { name: "Tiếp tục thanh toán" });
    await waitFor(() => expect(button).toBeEnabled()); fireEvent.click(button);
    await waitFor(() => expect(api.payment).toHaveBeenCalledWith(expect.objectContaining({ orderId: "9" })));
    expect(api.create).not.toHaveBeenCalled();
    expect(api.status).toHaveBeenCalledTimes(2);
  });
  it("resumes the server-owned pending key instead of starting another attempt", async () => {
    api.status.mockResolvedValue(state("pending", { action: "resume", requestKey: "payment-original", expiresAt: "2099-01-01T00:00:00.000Z" }));
    render(<PaymentStatus />);
    const button = await screen.findByRole("button", { name: "Tiếp tục thanh toán" });
    await waitFor(() => expect(button).toBeEnabled()); fireEvent.click(button);
    await waitFor(() => expect(api.payment).toHaveBeenCalledWith({ orderId: "9", requestKey: "payment-original", locale: "vn" }));
  });
  it("offers no retry for an unresolved pending attempt", async () => {
    api.status.mockResolvedValue(state("pending", { action: "wait" }));
    render(<PaymentStatus />); await screen.findByRole("heading", { name: "Thanh toán chưa hoàn tất" });
    expect(screen.queryByRole("button", { name: "Tiếp tục thanh toán" })).not.toBeInTheDocument();
    expect(api.payment).not.toHaveBeenCalled();
  });
  it("does not infer order-placement success from a zero-total financial status", async () => {
    // A cancelled free order has the same financial facts: this response says
    // nothing about the order's fulfillment or cancellation state.
    api.status.mockResolvedValue({ data: { EC: 0, DT: { orderId: "9", paymentStatus: "paid", totalAmount: "0.0000", amountPaid: "0.0000", recovery: { action: "none" } } } });
    render(<PaymentStatus />);
    await screen.findByRole("heading", { name: "Đơn hàng không cần thanh toán" });
    expect(screen.queryByText("Đặt hàng thành công")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Tiếp tục thanh toán" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Xem đơn hàng" }));
    expect(api.navigate).toHaveBeenCalledWith("/orders/details/9");
  });
});
