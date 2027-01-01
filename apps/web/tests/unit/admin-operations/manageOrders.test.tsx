import { configureStore } from "@reduxjs/toolkit";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, type AxiosResponse } from "axios";
import { Provider } from "react-redux";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ManageOrders from "../../../src/components/ManageOrders/ManageOrders";
import { canCancel, nextStep } from "../../../src/components/ManageOrders/orderSteps";
import { orderMoney } from "../../../src/services/orderMoneyService";
import { readShopOrder, takeOrderStep } from "../../../src/services/orderService";
import { shopOrders, type OrderNeed, type ShopOrder } from "../../../src/services/shopOrdersService";
import type { OrderDto } from "../../../src/types/order";

vi.mock("../../../src/services/branchService", () => ({ getAllBranches: async () => ({ data: { DT: [{ id: "2", name: "Vườn Mẫu" }] } }) }));
vi.mock("../../../src/services/orderService", () => ({ getOrder: vi.fn(), getOrdersByUserId: vi.fn(), readShopOrder: vi.fn(), takeOrderStep: vi.fn() }));
vi.mock("../../../src/services/shopOrdersService", async (original) => ({ ...await original<object>(), shopOrders: { list: vi.fn() } }));
vi.mock("../../../src/services/orderMoneyService", () => ({ orderMoney: { load: vi.fn(async () => []) }, orderMoneyProblem: vi.fn() }));

const order = (over: Partial<ShopOrder> = {}) => ({
  need: "confirm",
  id: "1", code: "ORD-1", status: "PENDING", fulfillmentStatus: "unfulfilled", fulfillmentType: "store_pickup", orderDate: "2026-12-25T02:00:00Z",
  branchId: "2", totalPrice: "330000.0000", subtotalAmount: "350000.0000", discountAmount: "20000.0000", shippingFee: "0.0000",
  customerName: "Lan", customerPhone: "0900000000", customerEmail: null, paymentMode: "cash_pickup", pickupDueAt: null, shipment: null, ordersDetails: [], ...over,
}) as unknown as ShopOrder;
const ready = { status: "CONFIRMED", fulfillmentStatus: "ready_for_pickup", pickupDueAt: "2026-12-27T02:00:00Z" } as const;
const refused = (code: string) => new AxiosError("refused", "ERR", undefined, undefined, { status: 409, data: { error: { code } } } as AxiosResponse);
const counts = (over: Partial<Record<OrderNeed, number>> = {}) => ({ refund: 0, exception: 0, payment: 0, overdue: 0, confirm: 0, prepare: 0, ...over });
const answer = (list: ShopOrder[], over: object = {}) => ({ orders: list, page: 1, limit: 20, totalItems: list.length, needs: counts({ confirm: 1 }), ...over });
const asked = () => vi.mocked(shopOrders.list).mock.calls.map(([query]) => query);
const Address = () => <output aria-label="address">{useLocation().search}</output>;
const admin = { adminInfo: { role: "STORE_OWNER", branchId: null } };
const show = (at = "/admin?tab=orders") => render(<Provider store={configureStore({ reducer: { admin: () => admin } })}><MemoryRouter initialEntries={[at]}><ManageOrders /><Address /></MemoryRouter></Provider>);
const open = async (...list: ShopOrder[]) => {
  vi.mocked(shopOrders.list).mockResolvedValue(answer(list));
  show();
  await screen.findByText("ORD-1");
};
/** The step worked, and this is the list the server gives afterwards. */
const moves = (...list: ShopOrder[]) => {
  vi.mocked(takeOrderStep).mockResolvedValue(undefined);
  vi.mocked(shopOrders.list).mockResolvedValue(answer(list));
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

  it("shows the matching pickup branch name and keeps an unknown branch identifiable", async () => {
    await open(order(), order({ id: "3" as ShopOrder["id"], code: "ORD-3", branchId: "4" as ShopOrder["branchId"] }));
    expect(await screen.findByText("Nhận tại chi nhánh Vườn Mẫu")).toBeVisible();
    expect(screen.getByText("Nhận tại chi nhánh #4")).toBeVisible();
  });

  it("opens with what waits for the shop, and says why each order waits", async () => {
    vi.mocked(shopOrders.list).mockResolvedValue(answer([order({ need: "overdue", ...ready }), order({ id: "2" as ShopOrder["id"], code: "ORD-2", need: "refund" })],
      { needs: counts({ overdue: 1, refund: 1 }) }));
    show();
    expect(await screen.findByText("Quá hạn lấy", { selector: "td *" })).toBeVisible();
    expect(asked()).toEqual([{ need: "any", search: "", page: 1 }]);
    expect(screen.getByRole("button", { name: "Cần xử lý 2" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("button", { name: /Có sự cố/ })).not.toBeInTheDocument();
    // Money comes first: a step would be refused until the refund is done.
    expect(screen.queryByRole("button", { name: "Xác nhận đơn ORD-2" })).not.toBeInTheDocument();
    click("Xem tiền ORD-2");
    expect(dialog().getByRole("region", { name: "Tiền của đơn" })).toBeVisible();
    expect(orderMoney.load).toHaveBeenCalledWith("2");
  });

  it("narrows to one reason, to all orders and to a search, and keeps the choice in the address", async () => {
    await open(order());
    click("Chờ xác nhận 1");
    await waitFor(() => expect(asked().at(-1)).toEqual({ need: "confirm", search: "", page: 1 }));
    expect(screen.getByLabelText("address")).toHaveTextContent("?tab=orders&need=confirm");
    click("Tất cả đơn");
    await waitFor(() => expect(asked().at(-1)).toEqual({ search: "", page: 1 }));
    fireEvent.change(await screen.findByLabelText("Trạng thái"), { target: { value: "cancelled" } });
    fireEvent.change(screen.getByLabelText("Tìm kiếm"), { target: { value: "Lan" } });
    await waitFor(() => expect(asked().at(-1)).toEqual({ status: "cancelled", search: "Lan", page: 1 }));
  });

  it("turns pages, and goes back to the first one with another filter", async () => {
    vi.mocked(shopOrders.list).mockResolvedValue(answer([order()], { totalItems: 41 }));
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Trang sau" }));
    await waitFor(() => expect(asked().at(-1)).toMatchObject({ page: 2 }));
    expect(await screen.findByText("Trang 2 / 3")).toBeVisible();
    click("Tất cả đơn");
    await waitFor(() => expect(asked().at(-1)).toEqual({ search: "", page: 1 }));
  });

  it("says that nothing waits, and offers another try when the list cannot be read", async () => {
    vi.mocked(shopOrders.list).mockRejectedValueOnce(new Error("down")).mockResolvedValue(answer([], { needs: counts() }));
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Thử lại" }));
    expect(await screen.findByText("Không có đơn nào đang chờ bạn.")).toBeVisible();
  });

  it("shows the last answer asked for, not the last one that came", async () => {
    let slow: (value: ReturnType<typeof answer>) => void = () => {};
    vi.mocked(shopOrders.list).mockReturnValueOnce(new Promise((resolve) => { slow = resolve; })).mockResolvedValue(answer([order({ code: "ORD-NEW" })]));
    show();
    click("Tất cả đơn");
    expect(await screen.findByText("ORD-NEW")).toBeVisible();
    await act(async () => slow(answer([order({ code: "ORD-OLD" })])));
    expect(screen.queryByText("ORD-OLD")).not.toBeInTheDocument();
  });

  it("confirms an order and shows where it stands afterwards", async () => {
    await open(order());
    moves(order({ status: "CONFIRMED", fulfillmentStatus: "preparing", need: "prepare", pickupDueAt: ready.pickupDueAt }));
    click("Xác nhận đơn ORD-1");
    expect(dialog().getByText(/48 giờ/)).toBeVisible();
    fireEvent.click(dialog().getByRole("button", { name: "Xác nhận đơn" }));
    expect(await screen.findByText("Cần chuẩn bị", { selector: "td *" })).toBeVisible();
    expect(screen.getByRole("status", { name: "Kết quả" })).toHaveTextContent("Đã xác nhận đơn ORD-1");
    expect(takeOrderStep).toHaveBeenCalledWith("1", { action: "confirm" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Báo sẵn sàng ORD-1" })).toBeVisible();
    expect(screen.getByText(/Giữ đến/)).toBeVisible();
  });

  it("says how much cash to take before the goods go, and sends exactly that", async () => {
    await open(order({ ...ready, need: null }));
    moves(order({ status: "COMPLETED", fulfillmentStatus: "fulfilled", need: null }));
    click("Bàn giao ORD-1");
    expect(dialog().getByText("Thu của khách")).toBeVisible();
    fireEvent.click(dialog().getByRole("button", { name: /Đã nhận 330.000 ₫ và giao hàng/ }));
    expect(await screen.findByText("Hoàn tất", { selector: ".hs-badge, .hs-badge *, td *" })).toBeVisible();
    expect(takeOrderStep).toHaveBeenCalledWith("1", { action: "handover", cashReceived: "330000.0000" });
  });

  it.each([["vnpay", /Đã trả qua VNPay/], ["none", /không phải trả tiền/], [null, /Đã trả trước/]] as const)("takes no cash for payment mode %s", async (paymentMode, note) => {
    await open(order({ ...ready, need: null, paymentMode }));
    moves(order({ status: "COMPLETED", fulfillmentStatus: "fulfilled", need: null }));
    click("Bàn giao ORD-1");
    expect(dialog().getByText(note)).toBeVisible();
    expect(dialog().queryByText("Thu của khách")).not.toBeInTheDocument();
    fireEvent.click(dialog().getByRole("button", { name: "Đã giao hàng" }));
    await waitFor(() => expect(takeOrderStep).toHaveBeenCalledWith("1", { action: "handover", cashReceived: null }));
  });

  it("cancels only with a reason, and keeps the cancelled order in the list", async () => {
    await open(order({ ...ready, need: null }));
    moves(order({ status: "CANCELLED", fulfillmentStatus: "cancelled", need: null }));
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
    vi.mocked(shopOrders.list).mockResolvedValue(answer([order({ status: "CANCELLED", fulfillmentStatus: "cancelled", need: null })]));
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

  it("opens a specific order directly from the order query parameter and clears it on close", async () => {
    vi.mocked(shopOrders.list).mockResolvedValue(answer([]));
    vi.mocked(readShopOrder).mockResolvedValueOnce(order({ id: "42" as ShopOrder["id"], code: "ORD-42" }));
    show("/admin?tab=orders&order=42");

    await waitFor(() => expect(readShopOrder).toHaveBeenCalledWith("42"));
    expect(await screen.findByRole("dialog", { name: "Chi tiết ORD-42" })).toBeVisible();
    fireEvent.click(dialog().getByRole("button", { name: "Đóng hộp thoại" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByLabelText("address")).toHaveTextContent("?tab=orders");
  });

  it("clears the order query parameter when loading the linked order fails so clicking again retries", async () => {
    vi.mocked(shopOrders.list).mockResolvedValue(answer([]));
    vi.mocked(readShopOrder).mockRejectedValueOnce(new Error("not found"));
    show("/admin?tab=orders&order=42");

    expect(await screen.findByRole("alert")).toHaveTextContent(/Không mở được đơn hàng/);
    await waitFor(() => expect(screen.getByLabelText("address")).toHaveTextContent("?tab=orders"));
  });
});
