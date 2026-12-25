import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  dispatch: vi.fn(), navigate: vi.fn(), getPickupBranches: vi.fn(),
  getPaymentCapabilities: vi.fn(), creatPayment: vi.fn(), createOrderThunk: vi.fn(), getOrderPaymentStatus: vi.fn(),
}));

const cartItems = [{
  id: "cart-1", productId: "11", productVariantId: "22", quantity: 2,
  price: "150000.0000", name: "Áo linen", images: [], choices: [{ code: "size", label: "Cỡ", value: "M" }],
}];
const state = { cart: { cartItems }, user: { currentUser: { userId: "7" } } };

vi.mock("react-router-dom", () => ({ useNavigate: () => mocks.navigate }));
vi.mock("../../../src/store/hooks", () => ({
  useAppDispatch: () => mocks.dispatch,
  useAppSelector: (selector: (value: typeof state) => unknown) => selector(state),
}));
vi.mock("../../../src/services/branchService", () => ({ getPickupBranches: mocks.getPickupBranches }));
vi.mock("../../../src/services/paymentService", () => ({
  getPaymentCapabilities: mocks.getPaymentCapabilities,
  creatPayment: mocks.creatPayment,
  getOrderPaymentStatus: mocks.getOrderPaymentStatus,
}));
vi.mock("../../../src/store/slices/orderSlice", () => ({ createOrderThunk: mocks.createOrderThunk }));
vi.mock("react-toastify", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import PaymentPage from "../../../src/components/PaymentPage/PaymentPage";

const fillPickup = async () => {
  fireEvent.change(screen.getByLabelText(/Họ và tên/), { target: { value: "Nguyễn An" } });
  fireEvent.change(screen.getByLabelText(/Số điện thoại/), { target: { value: "0900000000" } });
  await screen.findByRole("option", { name: /Chi nhánh Quận 1/ });
  fireEvent.change(screen.getByLabelText(/Điểm nhận hàng/), { target: { value: "2" } });
  const vnPay = screen.queryByRole("radio", { name: /VNPay/i });
  if (vnPay) fireEvent.click(vnPay);
};

const submitCheckout = () => {
  const form = screen.getByLabelText(/Họ và tên/).closest("form");
  expect(form).not.toBeNull();
  fireEvent.submit(form!);
};

describe("checkout readiness: capabilities and recovery", () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    vi.clearAllMocks();
    state.cart.cartItems = cartItems;
    mocks.getPickupBranches.mockResolvedValue([{ id: "2", name: "Chi nhánh Quận 1", address: "1 Lê Lợi", type: "branch" }]);
    mocks.getPaymentCapabilities.mockResolvedValue({ vnPayEnabled: true, payAtPickupEnabled: false });
    mocks.getOrderPaymentStatus.mockResolvedValue({ data: { EC: 0, DT: { orderId: "9", paymentStatus: "unpaid", totalAmount: "300000.0000", amountPaid: "0.0000", recovery: { action: "pay" } } } });
    mocks.createOrderThunk.mockImplementation((payload) => ({ type: "order/create", payload }));
    mocks.dispatch.mockImplementation(() => ({ unwrap: async () => ({ EC: 0, DT: { orderId: "9" } }) }));
    mocks.creatPayment.mockRejectedValue(new Error("Payment provider unavailable"));
  });

  it("offers no unsupported cash option and does not create an order when online payment is disabled", async () => {
    mocks.getPaymentCapabilities.mockResolvedValue({ vnPayEnabled: false, payAtPickupEnabled: false });
    render(<PaymentPage />);
    await fillPickup();

    expect(screen.queryByRole("radio", { name: /Thanh toán tại quầy/ })).not.toBeInTheDocument();
    submitCheckout();
    await waitFor(() => expect(mocks.getPaymentCapabilities).toHaveBeenCalled());
    expect(mocks.createOrderThunk).not.toHaveBeenCalled();
    expect(mocks.creatPayment).not.toHaveBeenCalled();
  });
  it("allows correcting checkout input after a definite server rejection without reusing its old key", async () => {
    mocks.dispatch.mockImplementationOnce(() => ({ unwrap: async () => { throw { name: "CheckoutRejected", message: "Checkout cannot be completed" }; } }));
    render(<PaymentPage />);
    await fillPickup(); submitCheckout();
    await screen.findByRole("alert");
    const oldKey = mocks.createOrderThunk.mock.calls[0][0].checkoutKey;
    fireEvent.change(screen.getByLabelText("Mã giảm giá"), { target: { value: "NEWCODE" } });
    submitCheckout();
    await waitFor(() => expect(mocks.creatPayment).toHaveBeenCalledTimes(1));
    expect(mocks.createOrderThunk).toHaveBeenCalledTimes(2);
    expect(mocks.createOrderThunk.mock.calls[1][0].checkoutKey).not.toBe(oldKey);
    expect(mocks.createOrderThunk.mock.calls[1][0].voucherCode).toBe("NEWCODE");
  });

  it("retries payment creation for the existing order after payment URL failure", async () => {
    render(<PaymentPage />);
    await fillPickup();
    submitCheckout();
    await waitFor(() => expect(mocks.creatPayment).toHaveBeenCalledTimes(1));
    await screen.findByRole("alert");
    const firstPaymentInput = mocks.creatPayment.mock.calls[0][0];

    submitCheckout();
    await waitFor(() => expect(mocks.creatPayment).toHaveBeenCalledTimes(2));
    expect(mocks.createOrderThunk).toHaveBeenCalledTimes(1);
    expect(mocks.creatPayment.mock.calls[1][0]).toEqual(firstPaymentInput);
    expect(firstPaymentInput).toMatchObject({ orderId: "9" });
  });

  it("restores the existing order after refresh so payment retry cannot create another order", async () => {
    const firstMount = render(<PaymentPage />);
    await fillPickup();
    submitCheckout();
    await waitFor(() => expect(mocks.creatPayment).toHaveBeenCalledTimes(1));
    await screen.findByRole("alert");
    const firstPaymentInput = mocks.creatPayment.mock.calls[0][0];
    firstMount.unmount();

    render(<PaymentPage />);
    await fillPickup();
    submitCheckout();
    await waitFor(() => expect(mocks.creatPayment).toHaveBeenCalledTimes(2));
    expect(mocks.createOrderThunk).toHaveBeenCalledTimes(1);
    expect(mocks.creatPayment.mock.calls[1][0]).toEqual(firstPaymentInput);
  });

  it("keeps the checkout idempotency key across refresh when the order response was lost", async () => {
    mocks.dispatch.mockImplementationOnce(() => ({ unwrap: async () => { throw new Error("Network response lost"); } }));
    const firstMount = render(<PaymentPage />);
    await fillPickup();
    submitCheckout();
    await screen.findByRole("alert");
    expect(mocks.createOrderThunk).toHaveBeenCalledTimes(1);
    const firstInput = mocks.createOrderThunk.mock.calls[0][0];
    firstMount.unmount();

    // Checkout may have committed and consumed the server cart before its response was lost.
    state.cart.cartItems = [];

    render(<PaymentPage />);
    await fillPickup();
    submitCheckout();
    await waitFor(() => expect(mocks.creatPayment).toHaveBeenCalledTimes(1));
    expect(mocks.createOrderThunk).toHaveBeenCalledTimes(2);
    expect(mocks.createOrderThunk.mock.calls[1][0]).toEqual(firstInput);
    expect(firstInput).toMatchObject({ branchId: "2", items: [{ variantId: "22", quantity: 2 }], checkoutKey: expect.any(String) });
  });
});
