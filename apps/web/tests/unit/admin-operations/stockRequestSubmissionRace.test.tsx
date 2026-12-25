import { configureStore } from "@reduxjs/toolkit";
import { fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { describe, expect, it, vi } from "vitest";
import stockRequestReducer from "../../../src/store/slices/stockRequestSlice";
import StockRequestCreatePage from "../../../src/pages/StockRequestCreatePage/StockRequestCreatePage";

const boundary = vi.hoisted(() => ({ createStockRequest: vi.fn() }));
vi.mock("../../../src/services/stockRequestService", async importOriginal => ({
  ...await importOriginal<typeof import("../../../src/services/stockRequestService")>(), ...boundary,
}));
vi.mock("../../../src/store/slices/branchSlice", () => ({ fetchBranches: () => ({ type: "test/branches-loaded" }) }));
vi.mock("../../../src/store/slices/inventorySlice", () => ({ fetchInventoryByBranch: () => ({ type: "test/inventory-loaded" }) }));

describe("stock request submission race", () => {
  it("REQ01 sends only one create intent while the first request is still awaiting acknowledgement", () => {
    boundary.createStockRequest.mockReturnValue(new Promise(() => {}));
    const store = configureStore({ reducer: {
      stockRequest: stockRequestReducer,
      branch: () => ({ branches: [
        { id: "1", code: "SHOP", name: "Shop", type: "branch" },
        { id: "2", code: "CENTRAL", name: "Central", type: "central" },
      ] }),
      inventory: () => ({ status: "succeeded", items: [{ name: "Áo", variants: [{ productVariantId: "3", choices: [{ code: "size", label: "Cỡ", value: "M" }], stock: 4 }] }] }),
      admin: () => ({ adminInfo: { branchId: "1" } }),
    } });
    render(<Provider store={store}><StockRequestCreatePage setActiveTab={vi.fn()} /></Provider>);
    fireEvent.change(screen.getByRole("combobox", { name: /Kho tổng cung cấp/ }), { target: { value: "2" } });
    fireEvent.change(screen.getByRole("combobox", { name: /Biến thể 1/ }), { target: { value: "3" } });
    const submit = screen.getByRole("button", { name: "Gửi yêu cầu" });
    fireEvent.click(submit);
    fireEvent.click(submit);
    expect(boundary.createStockRequest).toHaveBeenCalledTimes(1);
  });
});
