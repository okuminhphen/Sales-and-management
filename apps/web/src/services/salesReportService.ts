import { adminApi } from "../middlewares/axiosConfig";
import { parseV2Money } from "./database-v2.contract";

export type SalesAmounts = { sales: string; orders: number; refunds: string };
export type SalesPeriod = SalesAmounts & { start: string };
export type SalesReport = SalesAmounts & { from: string; to: string; by: "day" | "month"; periods: SalesPeriod[] };
/** `to` is the first day that does not count. */
export type SalesQuery = { from: string; to: string; by: "day" | "month"; branchId?: string };

const isAmounts = (value: unknown): value is SalesAmounts => {
  if (typeof value !== "object" || value === null) return false;
  const { sales, orders, refunds } = value as Record<string, unknown>;
  return parseV2Money(sales) !== null && parseV2Money(refunds) !== null && Number.isSafeInteger(orders) && (orders as number) >= 0;
};

export const salesReport = {
  /** What was handed over and what was given back. Neither is a profit. */
  async read(query: SalesQuery, signal?: AbortSignal): Promise<SalesReport> {
    const { data } = await adminApi.get<{ data?: SalesReport }>("/reports/sales", { params: query, signal });
    const report = data?.data;
    if (!isAmounts(report) || !Array.isArray(report.periods) || !report.periods.every((period) => isAmounts(period) && typeof period.start === "string")) {
      throw new TypeError("Invalid sales report");
    }
    return report;
  },
};
