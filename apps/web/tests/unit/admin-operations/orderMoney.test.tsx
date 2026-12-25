import { configureStore } from "@reduxjs/toolkit";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, type AxiosResponse } from "axios";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ManageOrders from "../../../src/components/ManageOrders/ManageOrders";
import { readShopOrder, takeOrderStep } from "../../../src/services/orderService";
import { shopOrders, type ShopOrder } from "../../../src/services/shopOrdersService";
import { adminApi } from "../../../src/middlewares/axiosConfig";

vi.mock("../../../src/services/orderService", () => ({ getOrder: vi.fn(), getOrdersByUserId: vi.fn(), readShopOrder: vi.fn(), takeOrderStep: vi.fn() }));
vi.mock("../../../src/services/shopOrdersService", async (original) => ({ ...await original<object>(), shopOrders: { list: vi.fn() } }));
vi.mock("../../../src/middlewares/axiosConfig", () => ({ adminApi: { get: vi.fn(), post: vi.fn() } }));

const order = (over: Partial<ShopOrder> = {}) => ({
  need: null, id: "1", code: "ORD-1", status: "PENDING", fulfillmentStatus: "unfulfilled", fulfillmentType: "store_pickup", orderDate: "2026-12-25T02:00:00Z",
  branchId: "2", totalPrice: "300000.0000", subtotalAmount: "300000.0000", discountAmount: "0.0000", shippingFee: "0.0000",
  customerName: "Lan", customerPhone: "0900000000", customerEmail: null, paymentMode: "vnpay", pickupDueAt: null, shipment: null, ordersDetails: [], ...over,
}) as unknown as ShopOrder;
const stopped = order({ need: "exception", fulfillmentStatus: "exception" });
const refund = (over: object = {}) => ({ id: "9", paymentId: "5", status: "pending", amount: "300000.0000", reason: "Hàng lỗi", reference: null, createdAt: "2026-12-25T03:00:00Z", completedAt: null, ...over });
const payment = (over: object = {}) => ({ id: "5", provider: "vnpay", status: "completed", amount: "300000.0000", transactionId: "14000001", createdAt: "2026-12-25T02:00:00Z", paidAt: "2026-12-25T02:05:00Z", refunds: [], ...over });
const answer = (...payments: object[]) => ({ data: { data: { payments } } });
const refused = (code: string) => new AxiosError("refused", "ERR", undefined, undefined, { status: 409, data: { error: { code } } } as AxiosResponse);

const now = (current: ShopOrder) => {
  vi.mocked(shopOrders.list).mockResolvedValue({ orders: [current], page: 1, limit: 20, totalItems: 1, needs: { refund: 0, exception: 0, payment: 0, overdue: 0, confirm: 0, prepare: 0 } });
  vi.mocked(readShopOrder).mockResolvedValue(current);
};
const open = async (current: ShopOrder, payments: object[] | Error, role = "STORE_OWNER") => {
  now(current);
  if (payments instanceof Error) vi.mocked(adminApi.get).mockRejectedValue(payments);
  else vi.mocked(adminApi.get).mockResolvedValue(answer(...payments));
  const admin = { adminInfo: { role, branchId: "2" } };
  render(<Provider store={configureStore({ reducer: { admin: () => admin } })}><MemoryRouter><ManageOrders /></MemoryRouter></Provider>);
  fireEvent.click(await screen.findByRole("button", { name: "Xem ORD-1" }));
  await waitFor(() => expect(within(screen.getByRole("region", { name: "Tiền của đơn" })).queryByRole("status", { name: "" })?.textContent ?? "").not.toContain("Đang tải"));
};
const money = () => within(screen.getByRole("region", { name: "Tiền của đơn" }));
const click = (name: string) => fireEvent.click(money().getByRole("button", { name }));
const has = (name: string) => money().queryByRole("button", { name }) !== null;

describe("the money of an order", () => {
  beforeEach(() => vi.resetAllMocks());

  it("opens a refund with a reason and shows the order as stopped", async () => {
    await open(order(), [payment()]);
    expect(adminApi.get).toHaveBeenCalledWith("/orders/1/payments");
    expect(money().getByText("VNPay · Mã 14000001")).toBeVisible();
    click("Hoàn tiền");
    click("Tạo khoản hoàn");
    expect(money().getByText("Hãy ghi lý do hoàn tiền.")).toBeVisible();
    expect(adminApi.post).not.toHaveBeenCalled();
    fireEvent.change(money().getByRole("textbox"), { target: { value: "  Hàng lỗi " } });
    vi.mocked(adminApi.get).mockResolvedValue(answer(payment({ refunds: [refund()] })));
    now(stopped);
    click("Tạo khoản hoàn");
    expect(await money().findByText("Chờ chuyển tiền")).toBeVisible();
    expect(adminApi.post).toHaveBeenCalledWith("/payments/5/refunds", { reason: "Hàng lỗi" });
    expect((await screen.findAllByText("Có sự cố")).length).toBe(2);
    expect([has("Hoàn tiền"), has("Báo sự cố"), has("Đã chuyển tiền"), has("Bỏ hoàn")]).toEqual([false, false, true, true]);
  });

  it("closes a refund only with the number of the transfer", async () => {
    await open(stopped, [payment({ refunds: [refund()] })]);
    click("Đã chuyển tiền");
    click("Xác nhận đã chuyển");
    expect(money().getByText("Hãy nhập mã của lần chuyển tiền.")).toBeVisible();
    fireEvent.change(money().getByRole("textbox"), { target: { value: "FT123" } });
    vi.mocked(adminApi.get).mockResolvedValue(answer(payment({ refunds: [refund({ status: "completed", reference: "FT123" })] })));
    now(order({ status: "CANCELLED", fulfillmentStatus: "cancelled" }));
    click("Xác nhận đã chuyển");
    expect(await money().findByText("Đã hoàn")).toBeVisible();
    expect(adminApi.post).toHaveBeenCalledWith("/refunds/9/complete", { reference: "FT123" });
    expect(money().getByText("Hàng lỗi · Mã FT123")).toBeVisible();
    expect(money().queryAllByRole("button")).toHaveLength(0);
  });

  it("drops a refund that was opened by mistake, after a second look", async () => {
    await open(stopped, [payment({ refunds: [refund()] })]);
    click("Bỏ hoàn");
    expect(adminApi.post).not.toHaveBeenCalled();
    expect(money().getByText(/khi bạn chưa chuyển tiền/)).toBeVisible();
    vi.mocked(adminApi.get).mockResolvedValue(answer(payment({ refunds: [refund({ status: "cancelled" })] })));
    click("Bỏ khoản hoàn");
    expect(await money().findByText("Đã bỏ")).toBeVisible();
    expect(adminApi.post).toHaveBeenCalledWith("/refunds/9/cancel", {});
    expect(has("Hoàn tiền")).toBe(true);
  });

  it("keeps what was typed and explains a refusal", async () => {
    await open(stopped, [payment({ refunds: [refund()] })]);
    click("Đã chuyển tiền");
    fireEvent.change(money().getByRole("textbox"), { target: { value: "FT123" } });
    vi.mocked(adminApi.post).mockRejectedValueOnce(refused("REFERENCE_USED")).mockRejectedValueOnce(new Error("network"));
    click("Xác nhận đã chuyển");
    expect(await money().findByText(/đã dùng cho một khoản hoàn khác/)).toBeVisible();
    expect(money().getByRole("textbox")).toHaveValue("FT123");
    click("Xác nhận đã chuyển");
    expect(await money().findByText(/Bấm lại cũng không làm hai lần/)).toBeVisible();
  });

  it("sends one request when both clicks come before the next render", async () => {
    await open(stopped, [payment({ refunds: [refund()] })]);
    click("Bỏ hoàn");
    vi.mocked(adminApi.post).mockReturnValue(new Promise(() => {}));
    const button = money().getByRole("button", { name: "Bỏ khoản hoàn" });
    act(() => { fireEvent.click(button); fireEvent.click(button); });
    expect(adminApi.post).toHaveBeenCalledTimes(1);
  });

  it("lets the branch report a problem and leaves the money to the owner", async () => {
    await open(order({ status: "CONFIRMED", fulfillmentStatus: "preparing" }), [payment()], "SALES_STAFF");
    expect([has("Hoàn tiền"), has("Báo sự cố")]).toEqual([false, true]);
    vi.mocked(takeOrderStep).mockResolvedValue(undefined);
    now(order({ status: "CONFIRMED", fulfillmentStatus: "exception" }));
    click("Báo sự cố");
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.click(dialog.getByRole("button", { name: "Báo sự cố" }));
    expect(dialog.getByText("Hãy ghi điều đã xảy ra.")).toBeVisible();
    fireEvent.change(dialog.getByRole("textbox"), { target: { value: "Vỡ" } });
    fireEvent.click(dialog.getByRole("button", { name: "Báo sự cố" }));
    expect(await screen.findByText("Có sự cố")).toBeVisible();
    expect(takeOrderStep).toHaveBeenCalledWith("1", { action: "exception", reason: "Vỡ" });
    // Solved: the order goes on from where it stopped.
    expect(screen.getByRole("button", { name: "Báo sẵn sàng ORD-1" })).toBeVisible();
  });

  it.each([
    ["money that came after the order was cancelled", order({ status: "CANCELLED", fulfillmentStatus: "cancelled" }), [payment()], [true, false]],
    ["goods that left the shop", order({ status: "COMPLETED", fulfillmentStatus: "fulfilled" }), [payment()], [false, false]],
    ["a payment without a result", order(), [payment({ status: "pending" })], [false, false]],
    ["a payment that failed", order(), [payment({ status: "failed" })], [false, false]],
    ["cash", order({ status: "COMPLETED", fulfillmentStatus: "fulfilled", paymentMode: "cash_pickup" }), [payment({ provider: "cash", transactionId: null })], [false, false]],
  ] as const)("offers the right thing for %s", async (_name, current, payments, expected) => {
    await open(current, [...payments]);
    expect([has("Hoàn tiền"), has("Báo sự cố")]).toEqual(expected);
  });

  it("says when nothing was paid, and when it could not find out", async () => {
    await open(order(), []);
    expect(money().getByText("Shop chưa nhận khoản tiền nào cho đơn này.")).toBeVisible();
  });
  it("offers to load again after a failure", async () => {
    await open(order(), new Error("down"));
    expect(await money().findByRole("alert")).toHaveTextContent("Chưa tải được");
    vi.mocked(adminApi.get).mockResolvedValue(answer(payment()));
    click("Tải lại");
    expect(await money().findByText("Đã nhận")).toBeVisible();
    expect(money().queryByRole("alert")).not.toBeInTheDocument();
  });
});
