import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import AdminPage from "../../../src/pages/AdminPage/AdminPage";
import type { Shop } from "../../../src/providers/ShopProvider";

let shop: Shop;
vi.mock("../../../src/providers/ShopProvider", () => ({ useShop: () => shop }));
vi.mock("../../../src/store/hooks", () => ({
  useAppDispatch: () => vi.fn(),
  useAppSelector: () => ({ adminInfo: { role: "INVENTORY_STAFF", accountId: "1" } }),
}));
vi.mock("../../../src/pages/InventoryPage/InventoryPage", () => ({ default: () => null }));

function Address() {
  return <output>{useLocation().pathname}</output>;
}

function openCommands() {
  render(<MemoryRouter initialEntries={["/admin"]}><AdminPage /><Address /></MemoryRouter>);
  const trigger = screen.getByRole("button", { name: "Mở bảng lệnh nhanh" });
  trigger.focus();
  fireEvent.keyDown(trigger, { key: "k", ctrlKey: true });
  expect(screen.getByRole("combobox")).toHaveFocus();
  return trigger;
}

afterEach(() => localStorage.removeItem("admin_theme"));

it("Ctrl+K dùng chủ đề tối mặc định và không dẫn ra ngoài bản nháp", () => {
  shop = { name: "Tiệm Mây", isHappyshop: false };
  const trigger = openCommands();
  expect(document.documentElement.dataset.adminTheme).toBe("dark");
  expect(screen.queryByRole("option", { name: /Mở trang bán hàng/ })).toBeNull();
  fireEvent.keyDown(screen.getByRole("combobox"), { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(trigger).toHaveFocus();
});

it("giữ lựa chọn sáng và dùng địa chỉ công khai của shop", () => {
  localStorage.setItem("admin_theme", "light");
  shop = { name: "Tiệm Mây", isHappyshop: false, storefront: "/s/tiem-may" };
  openCommands();
  expect(document.documentElement.dataset.adminTheme).toBe("light");
  const assign = vi.fn();
  vi.stubGlobal("location", { assign });
  try {
    fireEvent.click(screen.getByRole("option", { name: "Mở trang bán hàng" }));
    expect(assign).toHaveBeenCalledWith("/s/tiem-may");
  } finally {
    vi.unstubAllGlobals();
  }
});

it("HappyShop mở trang bán hàng tại gốc", () => {
  shop = { name: "HappyShop", isHappyshop: true };
  openCommands();
  fireEvent.click(screen.getByRole("option", { name: "Mở trang bán hàng" }));
  expect(screen.getByRole("status")).toHaveTextContent(/^\/$/);
});
