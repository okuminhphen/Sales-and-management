import { configureStore } from "@reduxjs/toolkit";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import SalesReport from "../../../src/pages/SalesReportPage/SalesReport";
import { getAllBranches } from "../../../src/services/branchService";
import { salesReport, type SalesReport as Report } from "../../../src/services/salesReportService";
import { visitReport, type VisitReport } from "../../../src/services/visitService";

vi.mock("../../../src/services/salesReportService", () => ({ salesReport: { read: vi.fn() } }));
vi.mock("../../../src/services/branchService", () => ({ getAllBranches: vi.fn() }));
vi.mock("../../../src/services/visitService", () => ({ visitReport: { read: vi.fn() } }));

const report = (over: Partial<Report> = {}): Report => ({ from: "2026-12-01", to: "2026-12-03", by: "day", sales: "450000.0000", orders: 3, refunds: "50000.0000",
  periods: [{ start: "2026-12-01", sales: "450000.0000", orders: 3, refunds: "0.0000" }, { start: "2026-12-02", sales: "0.0000", orders: 0, refunds: "50000.0000" }], ...over });
const visitsData = (over: Partial<VisitReport> = {}): VisitReport => ({
  from: "2026-12-01", to: "2026-12-27", by: "day",
  firstRecordedOn: "2026-12-02", orderScope: "shop",
  visits: 12, productViews: 8, checkouts: 4, onlineOrders: 3, trackedOrders: 1, abandonmentPercent: 75,
  periods: [], ...over,
});
const asked = () => vi.mocked(salesReport.read).mock.calls.map(([query]) => query);
const askedVisits = () => vi.mocked(visitReport.read).mock.calls.map(([query]) => query);
const show = async (role = "STORE_OWNER") => {
  const admin = { adminInfo: { role, branchId: "2" } };
  render(<Provider store={configureStore({ reducer: { admin: () => admin } })}><SalesReport /></Provider>);
  await screen.findByRole("table");
};
const pick = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("the sales report", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // 01:00 on the 26th in Vietnam, still the 25th in UTC.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-25T18:00:00Z") });
    vi.mocked(salesReport.read).mockResolvedValue(report());
    vi.mocked(visitReport.read).mockResolvedValue(visitsData());
    vi.mocked(getAllBranches).mockResolvedValue({ data: { DT: [{ id: "2", name: "Quận 1" }, { id: "3", name: "Thủ Đức" }] } } as never);
  });
  afterEach(() => { vi.useRealTimers(); });

  it("shows this month, with refunds as a number of their own", async () => {
    await show();
    expect(asked()).toEqual([{ from: "2026-12-01", to: "2026-12-27", by: "day" }]);
    const totals = within(screen.getByRole("region", { name: "Tổng của kỳ" }));
    expect(totals.getByText("450.000 ₫")).toBeVisible();
    expect(totals.getByText("50.000 ₫")).toBeVisible();
    expect(totals.getByText("3")).toBeVisible();
    expect(screen.getAllByRole("row").slice(1).map((row) => [...row.children].map(({ textContent }) => textContent))).toEqual([
      ["02/12/2026", "0 ₫", "0", "50.000 ₫"], ["01/12/2026", "450.000 ₫", "3", "0 ₫"]]);
    expect(screen.getByText(/không phải lợi nhuận/)).toBeVisible();
  });

  it.each([["7", "2026-12-20", "2026-12-27", "day"], ["last-month", "2026-11-01", "2026-12-01", "day"], ["year", "2026-01-01", "2027-01-01", "month"]])(
    "asks for the period %s in days of Vietnam", async (period, from, to, by) => {
      await show();
      pick("Kỳ xem", period);
      await waitFor(() => expect(asked().at(-1)).toEqual({ from, to, by }));
    });

  it("names months, not days, in a report by month", async () => {
    vi.mocked(salesReport.read).mockResolvedValue(report({ by: "month" }));
    await show();
    expect(screen.getAllByRole("rowheader", { name: "Tháng 12/2026" })).toHaveLength(2);
  });

  it("takes own days, both included, and asks only when they make sense", async () => {
    await show();
    pick("Kỳ xem", "custom");
    pick("Từ ngày", "2026-10-05");
    pick("Đến hết ngày", "2026-10-31");
    await waitFor(() => expect(asked().at(-1)).toEqual({ from: "2026-10-05", to: "2026-11-01", by: "day" }));
    const before = asked().length;
    pick("Đến hết ngày", "2026-10-01");
    expect(screen.getByText("Ngày cuối phải từ ngày đầu trở đi.")).toBeVisible();
    pick("Từ ngày", "2025-01-01");
    expect(await screen.findByText("Chọn tối đa 366 ngày.")).toBeVisible();
    expect(asked()).toHaveLength(before);
  });

  it("lets the owner look at one branch, and a manager only at their own", async () => {
    await show();
    fireEvent.change(await screen.findByLabelText("Chi nhánh"), { target: { value: "3" } });
    await waitFor(() => expect(asked().at(-1)).toEqual({ from: "2026-12-01", to: "2026-12-27", by: "day", branchId: "3" }));
  });

  it("asks nothing about branches for a manager", async () => {
    await show("BRANCH_MANAGER");
    expect(screen.queryByLabelText("Chi nhánh")).not.toBeInTheDocument();
    expect(getAllBranches).not.toHaveBeenCalled();
    expect(asked()).toEqual([{ from: "2026-12-01", to: "2026-12-27", by: "day" }]);
  });

  it("keeps the last period asked for, and offers another try after a failure", async () => {
    await show();
    let slow: (value: Report) => void = () => {};
    vi.mocked(salesReport.read).mockReturnValueOnce(new Promise((resolve) => { slow = resolve; })).mockRejectedValueOnce(new Error("down"));
    pick("Kỳ xem", "7");
    pick("Kỳ xem", "last-month");
    const again = await screen.findByRole("button", { name: "Thử lại" });
    await act(async () => slow(report()));
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    fireEvent.click(again);
    expect(await screen.findByRole("table")).toBeVisible();
    expect(asked().at(-1)).toEqual({ from: "2026-11-01", to: "2026-12-01", by: "day" });
  });

  it("shows shop visit metrics, recording start date and multi-tab explanation (spec 038)", async () => {
    await show();
    const section = within(screen.getByRole("region", { name: "Khách vào shop" }));
    expect(await section.findByText("Bắt đầu ghi từ 02/12/2026.")).toBeVisible();
    expect(section.getByText("12")).toBeVisible();
    expect(section.getByText("8")).toBeVisible();
    expect(section.getByText("4")).toBeVisible();
    expect(section.getByText("3")).toBeVisible();
    expect(section.getByText("75%")).toBeVisible();
    expect(section.getByText(/một người mở nhiều tab được tính nhiều lượt, gồm cả lượt của bạn/i)).toBeVisible();
    expect(askedVisits()).toEqual([{ from: "2026-12-01", to: "2026-12-27", by: "day" }]);
  });

  it("shows em-dash for null visit metrics and empty recording notice when no data exists (spec 038)", async () => {
    vi.mocked(visitReport.read).mockResolvedValue(visitsData({
      firstRecordedOn: null,
      visits: null,
      productViews: null,
      checkouts: null,
      onlineOrders: 2,
      trackedOrders: 0,
      abandonmentPercent: null,
    }));
    await show();
    const section = within(screen.getByRole("region", { name: "Khách vào shop" }));
    expect(await section.findByText("Chưa có dữ liệu lượt khách.")).toBeVisible();
    expect(section.getAllByText("—")).toHaveLength(4);
    expect(section.queryByText("0")).toBeNull();
    expect(section.getByText("2")).toBeVisible();
  });

  it("hides abandonment rate with explanation for branch-scoped orderScope and keeps shop-wide visits when filtering branch (spec 038)", async () => {
    vi.mocked(visitReport.read).mockResolvedValue(visitsData({
      orderScope: "branches",
      abandonmentPercent: null,
      onlineOrders: 1,
    }));
    await show("STORE_OWNER");
    const section = within(screen.getByRole("region", { name: "Khách vào shop" }));
    expect(await section.findByText("Đơn online chỉ tính chi nhánh của bạn nên không tính tỷ lệ.")).toBeVisible();
    expect(section.getByText("—")).toBeVisible();

    const callsBefore = askedVisits().length;
    fireEvent.change(await screen.findByLabelText("Chi nhánh"), { target: { value: "3" } });
    expect(await section.findByText(/lọc doanh số theo một chi nhánh.*cả cửa hàng/i)).toBeVisible();
    expect(askedVisits()).toHaveLength(callsBefore);
    expect(askedVisits().every((query) => !("branchId" in query))).toBe(true);
  });

  it("isolates partial errors between sales and visits and ignores stale visit responses (spec 038)", async () => {
    // 1. Visits fails while sales succeeds, with independent retry.
    vi.mocked(visitReport.read).mockRejectedValueOnce(new Error("visits down")).mockResolvedValueOnce(visitsData({ visits: 25 }));
    await show();
    expect(screen.getByRole("table")).toBeVisible();
    const section = within(screen.getByRole("region", { name: "Khách vào shop" }));
    const retryVisits = await section.findByRole("button", { name: "Thử lại lượt khách" });
    fireEvent.click(retryVisits);
    expect(await section.findByText("25")).toBeVisible();

    // 2. Rapid date-range change: stale slow visit response must not overwrite newer period.
    let resolveSlow!: (value: VisitReport) => void;
    vi.mocked(visitReport.read)
      .mockReturnValueOnce(new Promise((resolve) => { resolveSlow = resolve; }))
      .mockResolvedValueOnce(visitsData({ visits: 99 }));
    pick("Kỳ xem", "7");
    pick("Kỳ xem", "last-month");
    expect(await section.findByText("99")).toBeVisible();
    await act(async () => resolveSlow(visitsData({ visits: 11 })));
    expect(section.getByText("99")).toBeVisible();
    expect(section.queryByText("11")).toBeNull();

    // 3. Sales fails while visits succeeds: visits remain visible.
    vi.mocked(salesReport.read).mockRejectedValueOnce(new Error("sales down"));
    vi.mocked(visitReport.read).mockResolvedValueOnce(visitsData({ visits: 44 }));
    pick("Kỳ xem", "30");
    expect(await screen.findByText("Chưa đọc được báo cáo của kỳ này.")).toBeVisible();
    expect(await section.findByText("44")).toBeVisible();
  });
});
