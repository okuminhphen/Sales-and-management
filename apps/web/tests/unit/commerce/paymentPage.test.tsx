import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockDispatch = vi.fn();
const mockNavigate = vi.fn();
const mockGetPickupBranches = vi.fn();

const cartItem = {
  id: "cart-1",
  productId: "11",
  productVariantId: "22",
  quantity: 2,
  price: "150000.0000",
  name: "Áo linen",
  images: [],
  choices: [{ code: "size", label: "Cỡ", value: "M" }],
};

vi.mock("react-router-dom", () => ({ useNavigate: () => mockNavigate }));
vi.mock("../../../src/store/hooks", () => ({
  useAppDispatch: () => mockDispatch,
  useAppSelector: (selector: (state: unknown) => unknown) => selector({
    cart: { cartItems: [cartItem] },
    user: { currentUser: { userId: "7" } },
  }),
}));
vi.mock("../../../src/services/branchService", () => ({
  getPickupBranches: (...args: unknown[]) => mockGetPickupBranches(...args),
}));
vi.mock("../../../src/services/paymentService", () => ({
  getPaymentCapabilities: vi.fn(async () => ({ vnPayEnabled: true, payAtPickupEnabled: false })),
  creatPayment: vi.fn(async () => { throw new Error("Gateway unavailable"); }),
}));
vi.mock("../../../src/store/slices/orderSlice", () => ({
  createOrderThunk: vi.fn((payload) => ({ type: "order/create", payload })),
}));
vi.mock("react-toastify", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import PaymentPage from "../../../src/components/PaymentPage/PaymentPage";

describe("PaymentPage", () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.clearAllMocks();
    mockGetPickupBranches.mockResolvedValue([{ id: "2", name: "Chi nhánh Quận 1", address: "1 Lê Lợi", type: "branch" }]);
    mockDispatch.mockReturnValue({ unwrap: vi.fn().mockResolvedValue({ DT: { orderId: "9" } }) });
  });

  it("submits a typed pickup checkout and never renders an empty image source", async () => {
    const { container } = render(<PaymentPage />);

    expect(container.querySelector('img[src=""]')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Họ và tên/), { target: { value: "Nguyễn An" } });
    fireEvent.change(screen.getByLabelText(/Số điện thoại/), { target: { value: "0900000000" } });
    fireEvent.change(await screen.findByLabelText(/Điểm nhận hàng/), { target: { value: "2" } });
    await waitFor(() => expect(screen.getByRole("button", { name: "Tiếp tục tới VNPay" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Tiếp tục tới VNPay" }));

    await waitFor(() => expect(mockDispatch).toHaveBeenCalledWith(expect.objectContaining({ type: "order/create" })));
    expect(await screen.findByRole("alert")).toHaveTextContent("không tạo thêm đơn");
  });
});
