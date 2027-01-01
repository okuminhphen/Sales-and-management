import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Provider } from "react-redux";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import InventoryPage from "../../../src/pages/InventoryPage/InventoryPage";
import { getInventoryByBranch } from "../../../src/services/inventoryService";
import { storeProducts } from "../../../src/services/storeProductService";
import store from "../../../src/store/store";
import { loginAdmin, logoutAdmin } from "../../../src/store/slices/adminSlice";
import type { AdminSession } from "../../../src/types/auth";

vi.mock("../../../src/services/inventoryService", () => ({ getInventoryByBranch: vi.fn() }));
vi.mock("../../../src/services/storeProductService", async (original) => ({ ...await original<object>(), storeProducts: { changeStock: vi.fn() } }));

const enter = (role: string) => {
  act(() => { store.dispatch(loginAdmin.pending("1", { username: "", password: "" }));
    store.dispatch(loginAdmin.fulfilled({ token: "t", accountId: "31", role, branchId: "5" } as unknown as AdminSession, "1", { username: "", password: "" })); });
  render(<Provider store={store}><InventoryPage /></Provider>);
};
const stock = (available: number) => ({ data: { EC: 0, DT: [{ id: "7", name: "Áo linen", 
  variants: [{ productVariantId: "71", price: "490000.0000", choices: [{ code: "size", label: "Cỡ", value: "M" }, { code: "color", label: "Màu", value: "Kem" }], stock: available, reserved: 0, available }] }] } }) as never;

beforeEach(() => { vi.resetAllMocks(); vi.mocked(getInventoryByBranch).mockResolvedValue(stock(3)); });
afterEach(() => { cleanup(); act(() => { store.dispatch(logoutAdmin()); }); sessionStorage.clear(); });

it("lets a stock keeper correct a SKU at their own branch and shows the new count", async () => {
  vi.mocked(storeProducts.changeStock).mockResolvedValue({ balanceAfter: 8 });
  enter("INVENTORY_STAFF");
  fireEvent.click(await screen.findByRole("button", { name: "Sửa tồn Áo linen Cỡ: M · Màu: Kem" }));
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).queryByLabelText("Chi nhánh")).toBeNull();
  fireEvent.change(within(dialog).getByLabelText(/^Số lượng/), { target: { value: "5" } });
  vi.mocked(getInventoryByBranch).mockResolvedValue(stock(8));
  fireEvent.click(within(dialog).getByRole("button", { name: "Ghi nhận" }));
  await waitFor(() => expect(storeProducts.changeStock).toHaveBeenCalledWith({ branchId: "5", variantId: "71", quantityDelta: 5, reason: "Nhập hàng" }, expect.any(String)));
  expect(await screen.findByText("8 sản phẩm")).toBeVisible();
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("shows a seller the stock without a way to change it", async () => {
  enter("SALES_STAFF");
  expect(await screen.findByText("Cỡ: M · Màu: Kem")).toBeVisible();
  expect(screen.queryByRole("button", { name: /^Sửa tồn/ })).toBeNull();
});
