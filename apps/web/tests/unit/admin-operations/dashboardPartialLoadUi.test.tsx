import { fireEvent, render, screen } from "@testing-library/react";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import AdminPage from "../../../src/pages/AdminPage/AdminPage";
import adminReducer, { loginAdmin } from "../../../src/store/slices/adminSlice";
import { salesReport } from "../../../src/services/salesReportService";
import { shopOrders } from "../../../src/services/shopOrdersService";
import { shopProducts } from "../../../src/services/shopProductService";
import { addMonths, monthStart, vietnamToday } from "../../../src/utils/vietnamDay";

vi.mock("../../../src/components/AdminLeftNavbar/AdminLeftNavbar", () => ({ default: () => null }));
vi.mock("../../../src/components/AdminTopNavbar/AdminTopNavbar", () => ({ default: () => null }));
vi.mock("../../../src/components/RevenueChart/RevenueChart", () => ({ default: () => null }));
vi.mock("../../../src/services/shopProductService", () => ({ shopProducts: { list: vi.fn() } }));
vi.mock("../../../src/services/salesReportService", () => ({ salesReport: { read: vi.fn() } }));
vi.mock("../../../src/services/shopOrdersService", async (original) => ({ ...await original<object>(), shopOrders: { list: vi.fn() } }));

const amounts = { sales: "70000.0000", orders: 3, refunds: "0.0000" };
const needs = { refund: 0, exception: 0, payment: 0, overdue: 0, confirm: 8, prepare: 1 };

describe("dashboard partial-load recovery (DASH02)", () => {
  beforeEach(() => { vi.clearAllMocks(); sessionStorage.clear(); });

  it.each(["orders", "report"])("shows an error when the %s cannot be read, and asks for everything again", async (part) => {
    vi.mocked(shopProducts.list).mockResolvedValue({ page: 1, limit: 1, totalItems: 1204, items: [] });
    vi.mocked(shopOrders.list).mockResolvedValue({ orders: [], page: 1, limit: 5, totalItems: 0, needs });
    vi.mocked(salesReport.read).mockResolvedValue({ from: "", to: "", by: "month", ...amounts, periods: [{ start: "2026-11-01", ...amounts }, { start: "2026-12-01", ...amounts }] });
    vi.mocked(part === "orders" ? shopOrders.list : salesReport.read).mockRejectedValueOnce(new Error("Unavailable"));
    const store = configureStore({ reducer: { admin: adminReducer } });
    store.dispatch(loginAdmin.pending("login", { username: "admin", password: "unused" }));
    store.dispatch(loginAdmin.fulfilled({ accountId: "1", userId: "1", token: "test", role: "SUPER_ADMIN", branchId: null } as never, "login", { username: "admin", password: "unused" }));
    render(<Provider store={store}><MemoryRouter><AdminPage /></MemoryRouter></Provider>);
    expect(await screen.findByText("Không tải được dashboard")).toBeVisible();
    expect(screen.queryByRole("region", { name: "Chỉ số chính" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(await screen.findByRole("heading", { name: "Tình hình kinh doanh" })).toBeVisible();
    // Every number comes from the server. Neither the catalogue nor the orders are loaded whole.
    for (const number of ["1204", "70.000 ₫", "9"]) expect(screen.getByText(number)).toBeVisible();
    expect(vi.mocked(shopProducts.list).mock.calls.map(([query]) => query)).toEqual([{ limit: 1 }, { limit: 1 }]);
    expect(vi.mocked(shopOrders.list).mock.calls.map(([query]) => query)).toEqual([{ search: "", page: 1, limit: 5 }, { search: "", page: 1, limit: 5 }]);
    const month = monthStart(vietnamToday());
    expect(vi.mocked(salesReport.read).mock.calls[0]![0]).toEqual({ from: addMonths(month, -11), to: addMonths(month, 1), by: "month" });
  });
});
