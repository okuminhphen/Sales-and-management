import { configureStore } from "@reduxjs/toolkit";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError } from "axios";
import { Provider } from "react-redux";
import { beforeEach, describe, expect, it, vi } from "vitest";
import StockRequestPage from "../../../src/pages/StockRequestPage/StockRequestPage";
import StockRequestAdminPage from "../../../src/pages/StockRequestAdminPage/StockRequestAdminPage";
import stockRequestReducer from "../../../src/store/slices/stockRequestSlice";

const api = vi.hoisted(() => ({
  getMyStockRequests: vi.fn(), getPendingStockRequests: vi.fn(), updateStockRequestInfo: vi.fn(), approveStockRequest: vi.fn(), rejectStockRequest: vi.fn(),
}));
vi.mock("../../../src/services/stockRequestService", async importOriginal => ({
  ...await importOriginal<typeof import("../../../src/services/stockRequestService")>(), ...api,
}));
vi.mock("../../../src/store/slices/branchSlice", () => ({ fetchBranches: () => ({ type: "test/branches" }) }));
vi.mock("../../../src/store/slices/inventorySlice", () => ({ fetchInventoryByBranch: () => ({ type: "test/inventory" }) }));
const request = (id = "9", status = "pending") => ({
  id, code: `REQ-${id}`, fromBranchId: "1", toBranchId: "2", createdBy: "3", status,
  items: [{ productVariantId: "4", quantity: 2, note: "Trưng bày" }],
});
const envelope = (DT: unknown) => ({ data: { EC: 0, EM: "OK", DT } });
const httpError = (status: number, EM: string) => new AxiosError(EM, "ERR_BAD_RESPONSE", undefined, undefined, {
  status, data: { EC: -1, EM, DT: null }, headers: {}, statusText: "Failed", config: {} as never,
});
const createStore = () => configureStore({ reducer: {
  stockRequest: stockRequestReducer,
  branch: () => ({ branches: [{ id: "1", code: "CH", name: "Cửa hàng", type: "branch" }, { id: "2", code: "KT", name: "Kho tổng", type: "central" }] }),
  inventory: () => ({ items: [] }), admin: () => ({ adminInfo: { branchId: "1" } }),
} });

describe("REQ02/REQ04 stock request conflict and acknowledgement", () => {
  beforeEach(() => { vi.clearAllMocks(); sessionStorage.clear(); });

  it("sends only one approval when the user confirms twice before pending state renders", async () => {
    api.getPendingStockRequests.mockResolvedValue(envelope([request()]));
    const completions: Array<() => void> = [];
    api.approveStockRequest.mockImplementation(() => new Promise(resolve => {
      completions.push(() => resolve(envelope(null)));
    }));
    render(<Provider store={createStore()}><StockRequestAdminPage /></Provider>);
    fireEvent.click(await screen.findByRole("button", { name: "Duyệt REQ-9" }));
    const confirm = screen.getByRole("button", { name: "Duyệt yêu cầu" });
    act(() => { fireEvent.click(confirm); fireEvent.click(confirm); });
    await act(async () => { completions.forEach(complete => complete()); });
    expect(screen.queryByRole("button", { name: "Duyệt REQ-9" })).not.toBeInTheDocument();
    expect(api.approveStockRequest).toHaveBeenCalledTimes(1);
  });

  it("does not leave a saved update resubmittable when only the following list reload fails", async () => {
    let persisted = request();
    api.getMyStockRequests.mockResolvedValueOnce(envelope([persisted]))
      .mockRejectedValueOnce(httpError(503, "Danh sách tạm thời không tải được"))
      .mockImplementation(async () => envelope([persisted]));
    api.updateStockRequestInfo.mockImplementation(async (_id, payload) => {
      persisted = { ...persisted, ...payload }; return envelope(null);
    });
    render(<Provider store={createStore()}><StockRequestPage setActiveTab={vi.fn()} /></Provider>);
    fireEvent.click(await screen.findByRole("button", { name: "Sửa REQ-9" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Số lượng" }), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Lưu thay đổi" }));
    await screen.findByText("Danh sách tạm thời không tải được");
    expect(screen.queryByRole("dialog", { name: "Sửa REQ-9" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(await screen.findByText("1 dòng · 5 sản phẩm")).toBeVisible();
    expect(api.updateStockRequestInfo).toHaveBeenCalledTimes(1);
  });

  it("reloads the current approved state after an edit loses a race to approval", async () => {
    api.getMyStockRequests.mockResolvedValueOnce(envelope([request()]))
      .mockResolvedValue(envelope([request("9", "approved")]));
    api.updateStockRequestInfo.mockRejectedValue(httpError(409, "Yêu cầu không còn ở trạng thái chờ duyệt"));
    render(<Provider store={createStore()}><StockRequestPage setActiveTab={vi.fn()} /></Provider>);
    fireEvent.click(await screen.findByRole("button", { name: "Sửa REQ-9" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Ghi chú" }), { target: { value: "Bản chỉnh chưa được lưu" } });
    fireEvent.click(screen.getByRole("button", { name: "Lưu thay đổi" }));
    await within(screen.getByRole("dialog")).findByText("Yêu cầu không còn ở trạng thái chờ duyệt");
    await waitFor(() => expect(api.getMyStockRequests).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole("cell", { name: "Đã duyệt" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Sửa REQ-9" })).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Ghi chú" })).toHaveValue("Bản chỉnh chưa được lưu");
    expect(screen.getByRole("button", { name: "Lưu thay đổi" })).toBeDisabled();
  });

  it.each(["", "x".repeat(501)])("REQ04 retains an invalid rejection reason without sending a mutation (%s)", async note => {
    api.getPendingStockRequests.mockResolvedValue(envelope([request()]));
    render(<Provider store={createStore()}><StockRequestAdminPage /></Provider>);
    fireEvent.click(await screen.findByRole("button", { name: "Từ chối REQ-9" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Lý do từ chối" }), { target: { value: note } });
    fireEvent.click(screen.getByRole("button", { name: "Từ chối yêu cầu" }));
    expect(api.rejectStockRequest).not.toHaveBeenCalled();
    expect(screen.getByRole("textbox", { name: "Lý do từ chối" })).toHaveValue(note);
    expect(within(screen.getByRole("dialog")).getByRole("alert")).toBeVisible();
  });

  it("keeps a newer approval confirmation when an earlier cancelled confirmation completes", async () => {
    api.getPendingStockRequests.mockResolvedValue(envelope([request("9"), request("10")]));
    let finish!: (value: unknown) => void;
    api.approveStockRequest.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    render(<Provider store={createStore()}><StockRequestAdminPage /></Provider>);
    fireEvent.click(await screen.findByRole("button", { name: "Duyệt REQ-9" }));
    fireEvent.click(screen.getByRole("button", { name: "Duyệt yêu cầu" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Hủy" }));
    fireEvent.click(screen.getByRole("button", { name: "Duyệt REQ-10" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Duyệt REQ-10");
    await act(async () => { finish(envelope(null)); });
    expect(screen.getByRole("dialog", { name: "Xác nhận duyệt yêu cầu" })).toHaveTextContent("Duyệt REQ-10");
    expect(api.approveStockRequest).toHaveBeenCalledTimes(1);
  });
});
