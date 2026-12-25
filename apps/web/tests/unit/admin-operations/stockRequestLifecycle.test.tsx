import { configureStore } from "@reduxjs/toolkit";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ getMyStockRequests: vi.fn(), deleteStockRequest: vi.fn() }));
vi.mock("../../../src/services/stockRequestService", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../../src/services/stockRequestService")>(),
  ...api,
}));
vi.mock("../../../src/store/slices/branchSlice", () => ({ fetchBranches: () => ({ type: "test/branches" }) }));
vi.mock("../../../src/store/slices/inventorySlice", () => ({ fetchInventoryByBranch: () => ({ type: "test/inventory" }) }));

import stockRequestReducer from "../../../src/store/slices/stockRequestSlice";
import StockRequestPage from "../../../src/pages/StockRequestPage/StockRequestPage";

const request = (status: string) => ({
  id: "9", code: "REQ-9", fromBranchId: "1", toBranchId: "2", createdBy: "3", status,
  items: [{ productVariantId: "4", quantity: 2, note: null }],
});
const createStore = () => configureStore({ reducer: {
  stockRequest: stockRequestReducer,
  branch: () => ({ branches: [{ id: "1", name: "Cửa hàng", type: "branch" }, { id: "2", name: "Kho tổng", type: "central" }] }),
  inventory: () => ({ items: [] }),
  admin: () => ({ adminInfo: { branchId: "1" } }),
} });

describe("stock request persisted lifecycle", () => {
  beforeEach(() => vi.clearAllMocks());

  it("renders the cancelled request after cancel and reload without pending actions", async () => {
    let persisted = request("pending");
    api.getMyStockRequests.mockImplementation(async () => ({ data: { EC: 0, EM: "OK", DT: [persisted] } }));
    api.deleteStockRequest.mockImplementation(async () => {
      persisted = request("cancelled");
      return { data: { EC: 0, EM: "Đã hủy", DT: null } };
    });
    const store = createStore();
    const mount = () => render(<Provider store={store}><StockRequestPage setActiveTab={vi.fn()} /></Provider>);
    const first = mount();
    fireEvent.click(await screen.findByRole("button", { name: "Xóa REQ-9" }));
    fireEvent.click(screen.getByRole("button", { name: /^Xóa yêu cầu$/ }));
    await waitFor(() => expect(api.deleteStockRequest).toHaveBeenCalledWith("9"));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Xóa REQ-9" })).not.toBeInTheDocument());
    first.unmount();
    mount();
    expect(await screen.findByText("Đã hủy")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Xóa REQ-9" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sửa REQ-9" })).not.toBeInTheDocument();
  });

  it("renders fulfilled requests and keeps them read-only", async () => {
    api.getMyStockRequests.mockResolvedValue({ data: { EC: 0, EM: "OK", DT: [request("fulfilled")] } });
    render(<Provider store={createStore()}><StockRequestPage setActiveTab={vi.fn()} /></Provider>);
    expect(await screen.findByText("Đã đáp ứng")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Xem REQ-9" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sửa REQ-9" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Xóa REQ-9" })).not.toBeInTheDocument();
  });
});
