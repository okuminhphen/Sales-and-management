import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, type AxiosResponse } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ dispatch: vi.fn(), navigate: vi.fn(), quote: vi.fn(), place: vi.fn(), pay: vi.fn(), status: vi.fn(),
  state: { cart: { cartItems: [] as object[], status: "ready", error: null as string | null }, user: { currentUser: { userId: "7" } } } }));
vi.mock("../../../src/store/hooks", () => ({ useAppDispatch: () => api.dispatch, useAppSelector: (select: (value: typeof api.state) => unknown) => select(api.state) }));
vi.mock("react-router-dom", () => ({ useNavigate: () => api.navigate }));
vi.mock("../../../src/services/checkoutService", async (original) => ({ ...await original<object>(), readQuote: api.quote, placeOrder: api.place }));
vi.mock("../../../src/services/paymentService", () => ({ creatPayment: api.pay, getOrderPaymentStatus: api.status }));
vi.mock("../../../src/services/orderService", () => ({ getOrder: vi.fn() }));
import PaymentPage from "../../../src/components/PaymentPage/PaymentPage";
import type { CheckoutQuote, OrderInput, QuoteInput } from "../../../src/services/checkoutService";

const shirt = { id: "1", productId: "11", productVariantId: "22", name: "Áo linen", price: "150000.0000", quantity: 2, images: [], choices: [{ code: "size", label: "Cỡ", value: "M" }] };
const lamp = { id: "2", productId: "12", productVariantId: "33", name: "Đèn", price: "50000.0000", quantity: 1, images: [], choices: [] };
const refusal = (code: string, details: object[] = [], status = 409) => new AxiosError(code, undefined, undefined, undefined,
  { status, data: { error: { code, details } } } as AxiosResponse);
/** The server: prices per SKU, two branches, and a voucher worth 20.000. */
let price: string, missing: Record<string, string[]>, modes: string[];
const answer = ({ items, voucherCode, branchId }: QuoteInput): CheckoutQuote => {
  const subtotal = items.reduce((sum, { variantId, quantity }) => sum + quantity * Number(variantId === "22" ? price : "50000"), 0);
  const discount = voucherCode ? 20000 : 0;
  const text = (value: number) => value.toFixed(4) as never;
  return { quoteToken: branchId && `token:${branchId}:${subtotal - discount}`, expiresAt: "2026-12-25T10:00:00.000Z", subtotalAmount: text(subtotal), discountAmount: text(discount),
    totalAmount: text(subtotal - discount), paymentModes: modes as never,
    items: items.map(({ variantId, quantity }) => ({ variantId, quantity, unitPrice: text(Number(variantId === "22" ? price : "50000")), lineTotal: text(0) })) as never,
    branches: [["2", "Quận 1"], ["3", "Quận 3"]].map(([id, name]) => ({ id, name, address: "Địa chỉ", missing: missing[id!] ?? [] })) as never };
};
const total = () => screen.getByText("Tổng cộng").parentElement!;
const branch = () => screen.getByLabelText(/Điểm nhận hàng/);
const type = (label: RegExp | string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const send = () => screen.getByRole("button", { name: /^(Đặt hàng|Gửi lại|Tiếp tục thanh toán)/ });
const submit = () => fireEvent.submit(send().closest("form")!);
const contact = () => { type(/Họ và tên/, " Nguyễn An "); type(/Số điện thoại/, "0901234567"); };
const fill = async (id = "2") => {
  contact();
  await screen.findByRole("option", { name: /Quận 1/ });
  type(/Điểm nhận hàng/, id);
  await waitFor(() => expect(send()).toBeEnabled());
};
const sent = (call = 0) => api.place.mock.calls[call]![0] as OrderInput;

beforeEach(() => {
  vi.resetAllMocks(); sessionStorage.clear(); localStorage.clear();
  price = "150000"; missing = {}; modes = ["cash_pickup"];
  api.state.cart = { cartItems: [shirt], status: "ready", error: null };
  api.quote.mockImplementation(async (input: QuoteInput) => answer(input));
  api.place.mockImplementation(async ({ paymentMode }: OrderInput) => ({ id: "9", paymentMode }));
  api.status.mockResolvedValue({ data: { EC: 0, DT: { orderId: "9", paymentStatus: "unpaid", totalAmount: "300000.0000", amountPaid: "0.0000", recovery: { action: "pay" } } } });
  api.pay.mockRejectedValue(new Error("Lost response"));
});

const nonVisitStorageKeys = () =>
  Object.keys(sessionStorage).filter((key) => !/^(?:shop:[^:]+:)?visit:/.test(key));

describe("checkout page", () => {
  it("shows the prices of the server, not those of the cart, and places the order the customer saw", async () => {
    price = "160000";
    const { container } = render(<PaymentPage />);
    expect(container.querySelector('img[src=""]')).not.toBeInTheDocument();
    await fill();
    expect(total()).toHaveTextContent("320.000 ₫");
    expect(screen.getByText("2 × 160.000 ₫")).toBeVisible();
    submit();
    await waitFor(() => expect(api.navigate).toHaveBeenCalledWith("/orders/details/9", { replace: true }));
    expect(sent()).toEqual({ checkoutKey: expect.any(String), quoteToken: "token:2:320000", branchId: "2", recipientName: "Nguyễn An", recipientPhone: "0901234567",
      paymentMode: "cash_pickup", voucherCode: null, items: [{ variantId: "22", quantity: 2 }] });
    expect(api.pay).not.toHaveBeenCalled();
    expect(nonVisitStorageKeys()).toEqual([]);
  });

  it("asks again when the price moved, and waits for another press", async () => {
    render(<PaymentPage />); await fill();
    price = "170000"; api.place.mockRejectedValueOnce(refusal("PRICE_CHANGED"));
    submit();
    expect(await screen.findByRole("alert")).toHaveTextContent(/Giá vừa thay đổi/);
    expect(screen.getByRole("alert").nextElementSibling).toBe(send());
    await waitFor(() => expect(total()).toHaveTextContent("340.000 ₫"));
    expect(api.place).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText(/Họ và tên/)).toHaveValue(" Nguyễn An ");
    await waitFor(() => expect(send()).toBeEnabled()); submit();
    await waitFor(() => expect(api.place).toHaveBeenCalledTimes(2));
    expect(sent(1)).toMatchObject({ quoteToken: "token:2:340000" });
    expect(sent(1).checkoutKey).not.toBe(sent(0).checkoutKey);
  });

  it("says before choosing which branch lacks what, and moves on when a branch runs out", async () => {
    api.state.cart.cartItems = [shirt, lamp]; missing = { 3: ["33"] };
    render(<PaymentPage />); await fill();
    expect(screen.getByRole("option", { name: /Quận 3.*chưa đủ hàng/ })).toBeDisabled();
    expect(screen.getByText(/Quận 3 thiếu Đèn/)).toBeVisible();
    missing = { 2: ["22"] }; api.place.mockRejectedValueOnce(refusal("OUT_OF_STOCK", [{ path: ["items", 0], code: "out_of_stock" }]));
    submit();
    expect(await screen.findByRole("alert")).toHaveTextContent(/Áo linen.*vừa hết/);
    await waitFor(() => expect(branch()).toHaveValue(""));
    expect(await screen.findByRole("option", { name: /Quận 1.*chưa đủ hàng/ })).toBeDisabled();
    expect(screen.getByRole("option", { name: /Quận 3/ })).toBeEnabled();
  });

  it("suggests a smaller order when no branch has everything", async () => {
    missing = { 2: ["22"], 3: ["22"] };
    render(<PaymentPage />);
    expect(await screen.findByText(/Chưa điểm nhận nào đủ/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Sửa giỏ hàng" }));
    expect(api.navigate).toHaveBeenCalledWith("/cart");
    expect(send()).toBeDisabled();
  });

  it("applies a voucher before ordering, explains a refusal and keeps everything else", async () => {
    render(<PaymentPage />); await fill();
    api.quote.mockRejectedValueOnce(refusal("VOUCHER_NOT_ELIGIBLE", [{ path: ["voucherCode"], code: "below_minimum" }]));
    type("Mã giảm giá", "SALE"); fireEvent.click(screen.getByRole("button", { name: "Áp dụng" }));
    expect(await screen.findByText(/chưa đạt giá trị tối thiểu/)).toBeVisible();
    await waitFor(() => expect(total()).toHaveTextContent("300.000 ₫"));
    expect(branch()).toHaveValue("2"); expect(screen.getByLabelText("Mã giảm giá")).toHaveValue("SALE");
    await waitFor(() => expect(send()).toBeEnabled()); submit();
    await waitFor(() => expect(sent()).toMatchObject({ voucherCode: null, quoteToken: "token:2:300000" }));
  });

  it("applies a code that is still in the box before it orders, so nobody loses a discount", async () => {
    render(<PaymentPage />); await fill();
    type("Mã giảm giá", "sale"); submit();
    await waitFor(() => expect(total()).toHaveTextContent("280.000 ₫"));
    expect(api.place).not.toHaveBeenCalled();
    await waitFor(() => expect(send()).toBeEnabled()); submit();
    await waitFor(() => expect(sent()).toMatchObject({ voucherCode: "SALE", quoteToken: "token:2:280000" }));
  });

  it("removes an applied voucher", async () => {
    render(<PaymentPage />); await fill();
    type("Mã giảm giá", "SALE"); fireEvent.click(screen.getByRole("button", { name: "Áp dụng" }));
    fireEvent.click(await screen.findByRole("button", { name: "Bỏ mã SALE" }));
    await waitFor(() => expect(total()).toHaveTextContent("300.000 ₫"));
    expect(screen.getByLabelText("Mã giảm giá")).toHaveValue("");
  });

  it("offers the ways to pay this shop has, and none for a free order", async () => {
    modes = ["cash_pickup", "vnpay"];
    const view = render(<PaymentPage />); await fill();
    expect(screen.getByRole("radio", { name: /Tiền mặt khi nhận hàng/ })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: /VNPay/ })); submit();
    await waitFor(() => expect(api.pay).toHaveBeenCalledWith(expect.objectContaining({ orderId: "9" })));
    expect(sent().paymentMode).toBe("vnpay");
    view.unmount(); sessionStorage.clear(); modes = ["none"];
    render(<PaymentPage />); await fill();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    submit(); await waitFor(() => expect(sent(1).paymentMode).toBe("none"));
  });

  it("sends the same order again after a lost answer, even with an empty cart after a reload", async () => {
    api.place.mockRejectedValueOnce(new AxiosError("Network Error"));
    const first = render(<PaymentPage />); await fill(); submit();
    expect(await screen.findByRole("alert")).toHaveTextContent(/Chưa rõ/);
    expect(screen.queryByLabelText(/Điểm nhận hàng/)).not.toBeInTheDocument();
    expect(JSON.stringify({ ...sessionStorage })).not.toContain("0901234567");
    first.unmount(); api.state.cart.cartItems = [];
    render(<PaymentPage />); contact(); submit();
    await waitFor(() => expect(api.navigate).toHaveBeenCalledWith("/orders/details/9", { replace: true }));
    expect(sent(1)).toEqual(sent(0));
  });

  it("retains the original key when correcting contact details after a lost answer", async () => {
    api.place.mockRejectedValueOnce(new AxiosError("Network Error")).mockRejectedValueOnce(refusal("INVALID_INPUT", [], 400));
    render(<PaymentPage />); await fill(); submit();
    await screen.findByText(/Chưa rõ/);
    const original = sent().checkoutKey;
    submit();
    await waitFor(() => expect(api.place).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(send()).toBeEnabled());
    expect(JSON.stringify({ ...sessionStorage })).toContain(original);
    type(/Số điện thoại/, "0907654321");
    submit();
    await waitFor(() => expect(api.place).toHaveBeenCalledTimes(3));
    expect(sent(2).checkoutKey).toBe(original);
  });

  it("does not submit malformed phone numbers", async () => {
    render(<PaymentPage />); await fill();
    type(/Số điện thoại/, "12-x"); submit();
    expect(api.place).not.toHaveBeenCalled();
    expect(await screen.findByText(/ít nhất 8 chữ số/)).toBeVisible();
  });

  it("starts over when the server says the lost order was never made", async () => {
    api.place.mockRejectedValueOnce(new AxiosError("Network Error")).mockRejectedValueOnce(refusal("QUOTE_EXPIRED"));
    render(<PaymentPage />); await fill(); submit();
    await screen.findByText(/Chưa rõ/); submit();
    expect(await screen.findByText(/quá 15 phút/)).toBeVisible();
    await waitFor(() => expect(send()).toHaveTextContent(/^Đặt hàng/));
    expect(nonVisitStorageKeys()).toEqual([]);
  });

  it("keeps an uncertain order while the server is busy", async () => {
    api.place.mockRejectedValueOnce(new AxiosError("Network Error")).mockRejectedValueOnce(refusal("RATE_LIMITED", [], 429));
    render(<PaymentPage />); await fill(); submit();
    await screen.findByText(/Chưa rõ/); submit();
    await waitFor(() => expect(api.place).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(send()).toBeEnabled()); submit();
    await waitFor(() => expect(sent(2)).toEqual(sent(0)));
  });

  it("explains the limit on waiting orders and the goods that are gone", async () => {
    render(<PaymentPage />); await fill();
    api.place.mockRejectedValueOnce(refusal("TOO_MANY_OPEN_ORDERS")); submit();
    expect(await screen.findByRole("alert")).toHaveTextContent(/ba đơn/);
    fireEvent.click(screen.getByRole("button", { name: "Xem đơn của tôi" }));
    expect(api.navigate).toHaveBeenCalledWith("/orders/user/7");
    api.quote.mockRejectedValue(refusal("PRODUCT_UNAVAILABLE", [{ path: ["items", 0], code: "unavailable" }]));
    type(/Điểm nhận hàng/, "3");
    expect(await screen.findByText(/Áo linen.*không còn được bán/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Sửa giỏ hàng" }));
    expect(api.navigate).toHaveBeenCalledWith("/cart");
    expect(send()).toBeDisabled();
  });

  it("retries a price that could not be read", async () => {
    api.quote.mockRejectedValueOnce(new AxiosError("Network Error"));
    render(<PaymentPage />); contact();
    fireEvent.click(await screen.findByRole("button", { name: "Thử lại" }));
    expect(await screen.findByRole("option", { name: /Quận 1/ })).toBeInTheDocument();
    expect(screen.getByLabelText(/Họ và tên/)).toHaveValue(" Nguyễn An ");
  });

  it("shows the answer to the last question when answers arrive out of order", async () => {
    render(<PaymentPage />); await fill();
    let late!: () => void;
    api.quote.mockImplementationOnce((input: QuoteInput) => { const old = answer(input); return new Promise((done) => { late = () => done({ ...old, totalAmount: "1.0000" }); }); });
    type(/Điểm nhận hàng/, "3"); type(/Điểm nhận hàng/, "2");
    await waitFor(() => expect(send()).toBeEnabled());
    await act(async () => late());
    expect(total()).toHaveTextContent("300.000 ₫");
  });

  it("sends one order for two presses, and none before the cart is ready or the form is filled", async () => {
    api.place.mockReturnValue(new Promise(() => undefined));
    render(<PaymentPage />);
    await screen.findByRole("option", { name: /Quận 1/ }); submit();
    expect(await screen.findByRole("alert")).toHaveTextContent(/người nhận/);
    await fill(); submit(); submit();
    expect(api.place).toHaveBeenCalledTimes(1);
    expect(within(send().closest("form")!).getByRole("group", { name: "Thông tin đặt hàng" })).toBeDisabled();
  });

  it("does not ask for a price while the cart is loading", () => {
    api.state.cart.status = "loading"; render(<PaymentPage />);
    expect(api.quote).not.toHaveBeenCalled(); expect(send()).toBeDisabled();
  });

  it("drops the previous quote synchronously when changing branch and hides stale totals on failure", async () => {
    modes = ["cash_pickup", "vnpay"];
    render(<PaymentPage />); await fill("2");
    expect(total()).toHaveTextContent("300.000 ₫");
    expect(screen.getByRole("radio", { name: /Tiền mặt/ })).toBeVisible();
    let rejectNext!: (error: Error) => void;
    api.quote.mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectNext = reject; }));
    type(/Điểm nhận hàng/, "3");
    expect(send()).toBeDisabled();
    expect(screen.queryByText("Tổng cộng")).not.toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    await act(async () => rejectNext(new AxiosError("Network Error")));
    expect(await screen.findByRole("button", { name: "Thử lại" })).toBeVisible();
    expect(screen.queryByText("Tổng cộng")).not.toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(send()).toBeDisabled();
  });

  it("treats CUSTOMER_PROFILE_REQUIRED as a refusal instead of trapping the checkout in recovery", async () => {
    api.place.mockRejectedValueOnce(refusal("CUSTOMER_PROFILE_REQUIRED", [], 400));
    render(<PaymentPage />); await fill(); submit();
    expect(await screen.findByRole("alert")).not.toHaveTextContent(/Chưa rõ/);
    expect(nonVisitStorageKeys()).toEqual([]);
    expect(send()).toHaveTextContent(/^Đặt hàng/);
  });

  it("disables ordering and warns instead of ignoring submit when paymentModes is empty", async () => {
    modes = [];
    render(<PaymentPage />);
    contact();
    await screen.findByRole("option", { name: /Quận 1/ });
    type(/Điểm nhận hàng/, "2");
    await waitFor(() => expect(api.quote).toHaveBeenCalledTimes(2));
    expect(send()).toBeDisabled();
    submit();
    expect(api.place).not.toHaveBeenCalled();
    expect(await screen.findByRole("alert")).toHaveTextContent(/cách trả tiền/);
  });
});
