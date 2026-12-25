import { afterEach, describe, expect, it, vi } from "vitest";

import { revenuePoints } from "../../../src/components/RevenueChart/RevenueChart";
import { buildDashboardMetrics } from "../../../src/pages/AdminPage/dashboard-mappers";
import type { SalesPeriod } from "../../../src/services/salesReportService";
import { addDays, addMonths, monthStart, vietnamToday } from "../../../src/utils/vietnamDay";

const month = (start: string, sales: string, orders: number, refunds = "0.0000"): SalesPeriod => ({ start, sales, orders, refunds });
const needs = { refund: 1, exception: 0, payment: 0, overdue: 2, confirm: 3, prepare: 4 };

describe("numbers of the dashboard", () => {
  it("compares this month with the one before, on what was handed over", () => {
    expect(buildDashboardMetrics([month("2026-09-01", "150000.0000", 4), month("2026-10-01", "300001.0000", 2)], needs, 12)).toEqual({
      revenue: "300001.0000", revenueChange: 100, ordersCount: 2, ordersChange: -50, pendingCount: 10, productsCount: 12 });
  });

  it("compares large sums exactly, and nothing with nothing", () => {
    expect(buildDashboardMetrics([month("2026-09-01", "999999999999999.9999", 0), month("2026-10-01", "999999999999999.9999", 1)], needs, 0))
      .toMatchObject({ revenue: "999999999999999.9999", revenueChange: 0, ordersChange: null });
  });

  it("gives the chart whole dong per month", () => {
    expect(revenuePoints([month("2026-09-01", "0.0000", 0), month("2026-10-01", "100000.9000", 1)])).toEqual([
      { label: "Tháng 9/2026", value: 0 }, { label: "Tháng 10/2026", value: 100000 }]);
  });
});

describe("days in Vietnam", () => {
  afterEach(() => { vi.unstubAllEnvs(); });

  it("starts the day at 17:00 UTC, whatever the clock of the computer", () => {
    vi.stubEnv("TZ", "America/Los_Angeles");
    expect(vietnamToday(new Date("2026-09-30T16:59:59.000Z"))).toBe("2026-09-30");
    expect(vietnamToday(new Date("2026-09-30T17:00:00.000Z"))).toBe("2026-10-01");
  });

  it("counts days and months over the end of a year", () => {
    expect([addDays("2026-12-31", 1), addDays("2028-03-01", -1), monthStart("2026-12-26"), addMonths("2026-12-01", 1), addMonths("2026-01-01", -11)])
      .toEqual(["2027-01-01", "2028-02-29", "2026-12-01", "2027-01-01", "2025-02-01"]);
  });
});
