import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const paymentApi = vi.hoisted(() => ({ getOrderPaymentStatus: vi.fn() }));

vi.mock("../../../src/services/paymentService", () => ({
  getOrderPaymentStatus: paymentApi.getOrderPaymentStatus,
}));

import PaymentStatus from "../../../src/components/PaymentStatusPage/PaymentStatus";
import { toEmployeeUpdateInput } from "../../../src/pages/BranchDetail/BranchDetail";

const paymentResponse = (paymentStatus: string) => ({
  data: {
    EC: 0,
    EM: "OK",
    DT: {
      orderId: "9",
      paymentStatus,
      amountPaid: paymentStatus === "paid" ? "150000.0000" : "0.0000",
      totalAmount: "150000.0000",
    },
  },
});

const renderResult = (query: string) => render(
  <MemoryRouter initialEntries={[`/payment-status?${query}`]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
    <PaymentStatus />
  </MemoryRouter>,
);

describe("frontend readiness: employee partial edit", () => {
  it("does not clear salary or hire date when the ordinary employee form edits a name", () => {
    const update = toEmployeeUpdateInput({
      code: "NV_01", email: "", fullName: " Nguyễn An mới ", phone: "", position: "Bán hàng",
    });

    expect(update.fullName).toBe("Nguyễn An mới");
    expect(update).not.toHaveProperty("salary");
    expect(update).not.toHaveProperty("hiredAt");
  });
});

describe("frontend readiness: authoritative payment result", () => {
  beforeEach(() => {
    paymentApi.getOrderPaymentStatus.mockReset();
  });

  it("does not show success from forged return parameters for an order the server cannot find", async () => {
    paymentApi.getOrderPaymentStatus.mockRejectedValue(new Error("Order not found"));
    renderResult("orderId=999999&status=FAILED&responseCode=00&amount=129000");

    expect(screen.queryByRole("heading", { name: "Thanh toán thành công" })).not.toBeInTheDocument();
    await waitFor(() => expect(paymentApi.getOrderPaymentStatus).toHaveBeenCalled());
    expect(screen.queryByRole("heading", { name: "Thanh toán thành công" })).not.toBeInTheDocument();
  });

  it("waits for a server result before showing a successful payment", async () => {
    let settle!: (value: ReturnType<typeof paymentResponse>) => void;
    paymentApi.getOrderPaymentStatus.mockReturnValue(new Promise((resolve) => { settle = resolve; }));
    renderResult("orderId=9&status=SUCCESS&responseCode=00");

    expect(screen.queryByRole("heading", { name: "Thanh toán thành công" })).not.toBeInTheDocument();
    await waitFor(() => expect(paymentApi.getOrderPaymentStatus).toHaveBeenCalled());
    settle(paymentResponse("paid"));
    expect(await screen.findByRole("heading", { name: "Thanh toán thành công" })).toBeInTheDocument();
  });

  it.each(["unpaid", "pending", "partially_paid", "refunded"])(
    "does not turn server %s into success even when the URL claims responseCode=00",
    async (status) => {
      paymentApi.getOrderPaymentStatus.mockResolvedValue(paymentResponse(status));
      renderResult("orderId=9&status=SUCCESS&responseCode=00");

      expect(screen.queryByRole("heading", { name: "Thanh toán thành công" })).not.toBeInTheDocument();
      await waitFor(() => expect(paymentApi.getOrderPaymentStatus).toHaveBeenCalled());
      expect(screen.queryByRole("heading", { name: "Thanh toán thành công" })).not.toBeInTheDocument();
    },
  );

  it("shows success for the server-confirmed paid order despite misleading failed URL parameters", async () => {
    paymentApi.getOrderPaymentStatus.mockResolvedValue(paymentResponse("paid"));
    renderResult("orderId=9&status=FAILED&responseCode=24&amount=1");

    expect(await screen.findByRole("heading", { name: "Thanh toán thành công" })).toBeInTheDocument();
    expect(screen.getAllByText(/150\.000/)).toHaveLength(2);
  });

  it("cannot show success while a server request fails", async () => {
    paymentApi.getOrderPaymentStatus.mockRejectedValue(new Error("Network unavailable"));
    renderResult("orderId=9&status=SUCCESS&responseCode=00");

    expect(screen.queryByRole("heading", { name: "Thanh toán thành công" })).not.toBeInTheDocument();
    await waitFor(() => expect(paymentApi.getOrderPaymentStatus).toHaveBeenCalled());
    expect(screen.queryByRole("heading", { name: "Thanh toán thành công" })).not.toBeInTheDocument();
  });
});
