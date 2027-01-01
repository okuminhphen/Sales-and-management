import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import Cart from "../../../src/components/Cart/Cart";
import QuantityControl from "../../../src/components/storefront/QuantityControl/QuantityControl";
import { getProductAvailability } from "../../../src/services/productService";

const mocks = vi.hoisted(() => ({
  dispatch: vi.fn(),
  state: { user: { currentUser: null }, cart: {
    cartItems: [{
      id: "31",
      images: [] as string[],
      name: "Áo linen",
      price: "129000.0000",
      productId: "7",
      productVariantId: "21",
      quantity: 2,
      choices: [{ code: "size", label: "Cỡ", value: "M" }],
      catalogActive: true,
    }],
    error: null,
    totalPrice: 258000,
    totalQuantity: 2,
    status: "ready" as string,
    pendingRequests: [] as string[],
  } },
}));

vi.mock("../../../src/store/hooks", () => ({
  useAppDispatch: () => mocks.dispatch,
  useAppSelector: (selector: (state: typeof mocks.state) => unknown) => selector(mocks.state),
}));

vi.mock("react-redux", () => ({
  useDispatch: () => mocks.dispatch,
  useSelector: (selector: (state: typeof mocks.state) => unknown) => selector(mocks.state),
}));
vi.mock("../../../src/services/productService", () => ({ getProductAvailability: vi.fn().mockResolvedValue([{ variantId: "21", available: 1 }]) }));

describe("Cart", () => {
  beforeEach(() => { mocks.dispatch.mockClear(); vi.mocked(getProductAvailability).mockClear(); vi.mocked(getProductAvailability).mockResolvedValue([{ variantId: "21", available: 1 }]);
    mocks.state.cart.status = "ready"; mocks.state.cart.cartItems[0].catalogActive = true; mocks.state.cart.cartItems[0].images = [];
    mocks.state.cart.cartItems[0].quantity = 2; mocks.state.cart.error = null; mocks.state.cart.totalQuantity = 2; });
  it("renders safe item media and accessible cart actions", () => {
    const { container } = render(<MemoryRouter><Cart /></MemoryRouter>);

    expect(screen.getByRole("heading", { level: 1, name: "Giỏ hàng của bạn" })).toBeVisible();
    expect(screen.getByLabelText("Chưa có ảnh cho Áo linen")).toBeVisible();
    expect(container.querySelector('img[src=""]')).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Xóa Áo linen khỏi giỏ hàng" })).toBeVisible();
    expect(screen.getByRole("link", { name: /Tiến hành thanh toán/ })).toHaveAttribute("href", "/payment");

    fireEvent.click(screen.getByRole("button", { name: "Tăng số lượng" }));
    expect(mocks.dispatch).toHaveBeenCalled();
  });
  it("distinguishes loading from an empty cart", () => {
    mocks.state.cart.status = "loading";
    render(<MemoryRouter><Cart /></MemoryRouter>);
    expect(screen.getByRole("status", { name: "Đang tải giỏ hàng" })).toBeVisible();
    expect(screen.queryByRole("link", { name: /Tiến hành thanh toán/ })).not.toBeInTheDocument();
  });
  it("marks inactive products and blocks proceeding to checkout", () => {
    mocks.state.cart.cartItems[0].catalogActive = false;
    render(<MemoryRouter><Cart /></MemoryRouter>);
    expect(screen.getByText(/ngừng bán/)).toBeVisible();
    expect(screen.queryByRole("link", { name: /Tiến hành thanh toán/ })).not.toBeInTheDocument();
  });
  it("warns when a cart row exceeds available stock", async () => {
    render(<MemoryRouter><Cart /></MemoryRouter>);
    expect(await screen.findByText(/vượt tồn khả dụng/)).toBeVisible();
  });
  it("replaces a valid image URL that fails to load", () => {
    mocks.state.cart.cartItems[0].images = ["https://example.test/missing.jpg"];
    render(<MemoryRouter><Cart /></MemoryRouter>);
    fireEvent.error(screen.getByRole("img", { name: "Áo linen" }));
    expect(screen.getByLabelText("Chưa có ảnh cho Áo linen")).toBeVisible();
  });
  it("allows clearing and typing multi-digit quantities in QuantityControl before committing on blur", () => {
    const onChange = vi.fn();
    render(<QuantityControl max={99} onChange={onChange} value={5} />);
    const input = screen.getByRole("spinbutton", { name: "Số lượng" });
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.change(input, { target: { value: "2" } });
    fireEvent.change(input, { target: { value: "25" } });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.blur(input);
    expect(onChange).toHaveBeenCalledExactlyOnceWith(25);
  });
  it("decrements quantities above 99 by 1 and does not re-fetch availability when only quantity changes", async () => {
    vi.mocked(getProductAvailability).mockResolvedValue([{ variantId: "21", available: 150 }]);
    mocks.state.cart.cartItems[0].quantity = 120;
    mocks.state.cart.totalQuantity = 120;
    const { rerender } = render(<MemoryRouter><Cart /></MemoryRouter>);
    await screen.findByText("120 sản phẩm");
    expect(getProductAvailability).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Giảm số lượng" }));
    expect(mocks.dispatch).toHaveBeenCalled();
    mocks.state.cart.cartItems = [{ ...mocks.state.cart.cartItems[0], quantity: 119 }];
    mocks.state.cart.totalQuantity = 119;
    rerender(<MemoryRouter><Cart /></MemoryRouter>);
    expect(screen.getByRole("spinbutton", { name: "Số lượng" })).toHaveValue(119);
    expect(getProductAvailability).toHaveBeenCalledTimes(1);
  });
});

