import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockNavigate = vi.fn();

vi.mock("react-router-dom", () => ({
  useLocation: () => ({ search: "?orderId=9&amount=150000&bankCode=NCB&transactionNo=123&responseCode=00&status=SUCCESS" }),
  useNavigate: () => mockNavigate,
}));

import PaymentStatus from "../../../src/components/PaymentStatusPage/PaymentStatus";
vi.mock("../../../src/services/paymentService", () => ({ getOrderPaymentStatus: vi.fn(async () => ({ data: {
  EC: 0, DT: { orderId: "9", paymentStatus: "paid", totalAmount: "150000.0000", amountPaid: "150000.0000" },
} })) }));

describe("PaymentStatus", () => {
  beforeEach(() => vi.clearAllMocks());

  it("presents a server-confirmed payment with clear next actions", async () => {
    render(<PaymentStatus />);

    expect(await screen.findByRole("heading", { name: "Thanh toán thành công" })).toBeInTheDocument();
    expect(screen.getAllByText(/150\.000/)).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Xem đơn hàng" }));
    expect(mockNavigate).toHaveBeenCalledWith("/orders/details/9");
  });
});
