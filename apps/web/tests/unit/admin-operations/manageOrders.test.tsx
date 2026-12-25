import { configureStore } from "@reduxjs/toolkit";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, type AxiosResponse } from "axios";
import { Provider } from "react-redux";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ManageOrders from "../../../src/components/ManageOrders/ManageOrders";
import { canCancel, nextStep } from "../../../src/components/ManageOrders/orderSteps";
import { fetchAllOrders, takeOrderStep } from "../../../src/services/orderService";
import orders from "../../../src/store/slices/orderSlice";
import type { OrderDto } from "../../../src/types/order";

vi.mock("../../../src/services/orderService", () => ({ fetchAllOrders: vi.fn(), fetchOrdersByBranch: vi.fn(), getOrder: vi.fn(), getOrdersByUserId: vi.fn(), takeOrderStep: vi.fn() }));

const order = (over: Partial<OrderDto> = {}) => ({
  id: "1", code: "ORD-1", status: "PENDING", fulfillmentStatus: "unfulfilled", fulfillmentType: "store_pickup", orderDate: "2026-12-25T02:00:00Z",
  branchId: "2", totalPrice: "330000.0000", subtotalAmount: "350000.0000", discountAmount: "20000.0000", shippingFee: "0.0000",
  customerName: "Lan", customerPhone: "0900000000", customerEmail: null, paymentMode: "cash_pickup", pickupDueAt: null, shipment: null, ordersDetails: [], ...over,
}) as unknown as OrderDto;
const ready = { status: "CONFIRMED", fulfillmentStatus: "ready_for_pickup", pickupDueAt: "2026-12-27T02:00:00Z" } as const;
const refused = (code: string) => new AxiosError("refused", "ERR", undefined, undefined, { status: 409, data: { error: { code } } } as AxiosResponse);
const open = async (...list: OrderDto[]) => {
  vi.mocked(fetchAllOrders).mockResolvedValue({ data: { EC: 0, DT: list } } as never);
  const admin = { adminInfo: { role: "STORE_OWNER", branchId: null } };
  render(<Provider store={configureStore({ reducer: { orders, admin: () => admin } })}><ManageOrders /></Provider>);
  await screen.findByText("ORD-1");
};
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const dialog = () => within(screen.getByRole("dialog"));

describe("the next step of an order", () => {
  it("offers only what the shop can do now", () => {
    const step = (status: OrderDto["status"], fulfillmentStatus: OrderDto["fulfillmentStatus"], fulfillmentType: OrderDto["fulfillmentType"] = "store_pickup") => {
      const at = order({ status, fulfillmentStatus, fulfillmentType });
      return [nextStep(at), canCancel(at)];
    };
    expect(step("PENDING", "unfulfilled")).toEqual(["confirm", true]);
    expect(step("CONFIRMED", "preparing")).toEqual(["ready", true]);
    // Orders that were confirmed before there was a preparing step.
    expect(step("CONFIRMED", "unfulfilled")).toEqual(["ready", true]);
    expect(step("CONFIRMED", "ready_for_pickup")).toEqual(["handover", true]);
    // After a problem the order goes on from where it stopped.
    expect(step("PENDING", "exception")).toEqual(["confirm", true]);
    expect(step("CONFIRMED", "exception")).toEqual(["ready", true]);
    expect(step("COMPLETED", "fulfilled")).toEqual([null, false]);
    expect(step("CANCELLED", "cancelled")).toEqual([null, false]);
    expect(step("PENDING", "unfulfilled", "delivery")).toEqual([null, false]);
    expect(step("CONFIRMED", "unfulfilled", "carry_out")).toEqual([null, false]);
  });
});

describe("ManageOrders", () => {
  beforeEach(() => vi.clearAllMocks());

  it("confirms an order and shows where it stands afterwards", async () => {
    await open(order());
    vi.mocked(takeOrderStep).mockResolvedValue({ data: { EC: 0, DT: order({ status: "CONFIRMED", fulfillmentStatus: "preparing", pickupDueAt: ready.pickupDueAt }) } } as never);
    click("Xác nhận đơn ORD-1");
    expect(dialog().getByText(/48 giờ/)).toBeVisible();
    fireEvent.click(dialog().getByRole("button", { name: "Xác nhận đơn" }));
    expect(await screen.findByText("Đang chuẩn bị")).toBeVisible();
    expect(takeOrderStep).toHaveBeenCalledWith("1", { action: "confirm" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Báo sẵn sàng ORD-1" })).toBeVisible();
    expect(screen.getByText(/Giữ đến/)).toBeVisible();
  });

  it("says how much cash to take before the goods go, and sends exactly that", async () => {
    await open(order(ready));
    vi.mocked(takeOrderStep).mockResolvedValue({ data: { EC: 0, DT: order({ status: "COMPLETED", fulfillmentStatus: "fulfilled" }) } } as never);
    click("Bàn giao ORD-1");
    expect(dialog().getByText("Thu của khách")).toBeVisible();
    fireEvent.click(dialog().getByRole("button", { name: /Đã nhận 330.000 ₫ và giao hàng/ }));
    expect(await screen.findByText("Hoàn tất", { selector: ".hs-badge, .hs-badge *, td *" })).toBeVisible();
    expect(takeOrderStep).toHaveBeenCalledWith("1", { action: "handover", cashReceived: "330000.0000" });
  });

  it.each([["vnpay", /Đã trả qua VNPay/], ["none", /không phải trả tiền/], [null, /Đã trả trước/]] as const)("takes no cash for payment mode %s", async (paymentMode, note) => {
    await open(order({ ...ready, paymentMode }));
    vi.mocked(takeOrderStep).mockResolvedValue({ data: { EC: 0, DT: order({ status: "COMPLETED", fulfillmentStatus: "fulfilled" }) } } as never);
    click("Bàn giao ORD-1");
    expect(dialog().getByText(note)).toBeVisible();
    expect(dialog().queryByText("Thu của khách")).not.toBeInTheDocument();
    fireEvent.click(dialog().getByRole("button", { name: "Đã giao hàng" }));
    await waitFor(() => expect(takeOrderStep).toHaveBeenCalledWith("1", { action: "handover", cashReceived: null }));
  });

  it("cancels only with a reason, and keeps the cancelled order in the list", async () => {
    await open(order(ready));
    vi.mocked(takeOrderStep).mockResolvedValue({ data: { EC: 0, DT: order({ status: "CANCELLED", fulfillmentStatus: "cancelled" }) } } as never);
    click("Hủy ORD-1");
    fireEvent.click(dialog().getByRole("button", { name: "Hủy đơn hàng" }));
    expect(dialog().getByText("Hãy ghi lý do hủy.")).toBeVisible();
    expect(takeOrderStep).not.toHaveBeenCalled();
    fireEvent.change(dialog().getByRole("textbox"), { target: { value: "  Khách không đến  " } });
    fireEvent.click(dialog().getByRole("button", { name: "Hủy đơn hàng" }));
    await waitFor(() => expect(takeOrderStep).toHaveBeenCalledWith("1", { action: "cancel", reason: "Khách không đến" }));
    expect(await screen.findByText("Đã hủy", { selector: "td *" })).toBeVisible();
    expect(screen.getByText("ORD-1")).toBeVisible();
  });

  it.each([["PAYMENT_NOT_SETTLED", /chưa trả đủ/], ["HOLD_EXPIRED", /không còn được giữ/], ["PAYMENT_UNRESOLVED", /tiền của khách/], ["FORBIDDEN", /không có quyền/]])(
    "explains %s inside the dialog", async (code, text) => {
      await open(order());
      vi.mocked(takeOrderStep).mockRejectedValue(refused(code));
      click("Xác nhận đơn ORD-1");
      fireEvent.click(dialog().getByRole("button", { name: "Xác nhận đơn" }));
      expect(await dialog().findByRole("alert")).toHaveTextContent(text);
    });

  it("reads the list again when somebody else already moved the order", async () => {
    await open(order());
    vi.mocked(takeOrderStep).mockRejectedValue(refused("ORDER_STATE_CHANGED"));
    vi.mocked(fetchAllOrders).mockResolvedValue({ data: { EC: 0, DT: [order({ status: "CANCELLED", fulfillmentStatus: "cancelled" })] } } as never);
    click("Xác nhận đơn ORD-1");
    fireEvent.click(dialog().getByRole("button", { name: "Xác nhận đơn" }));
    expect(await screen.findByText("Đã hủy", { selector: "td *" })).toBeVisible();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(/vừa đổi trạng thái/);
  });

  it("AORD03 sends one step when both clicks precede the pending render", async () => {
    await open(order());
    vi.mocked(takeOrderStep).mockReturnValue(new Promise(() => {}));
    click("Xác nhận đơn ORD-1");
    const confirm = dialog().getByRole("button", { name: "Xác nhận đơn" });
    act(() => { fireEvent.click(confirm); fireEvent.click(confirm); });
    expect(takeOrderStep).toHaveBeenCalledTimes(1);
  });
});
