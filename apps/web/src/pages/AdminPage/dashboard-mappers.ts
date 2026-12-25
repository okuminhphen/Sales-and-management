import { parseV2Money } from "../../services/database-v2.contract";
import type { SalesPeriod } from "../../services/salesReportService";
import { orderNeeds, type OrderNeeds } from "../../services/shopOrdersService";

const moneyToUnits = (value: unknown): bigint => {
  const money = parseV2Money(value);
  return money ? BigInt(money.replace(".", "")) : 0n;
};

const percentageChange = (current: bigint | number, previous: bigint | number): number | null => {
  const currentUnits = typeof current === "bigint" ? current : BigInt(current);
  const previousUnits = typeof previous === "bigint" ? previous : BigInt(previous);
  if (previousUnits === 0n) return currentUnits === 0n ? 0 : null;
  return Number(((currentUnits - previousUnits) * 1_000n) / previousUnits) / 10;
};

export type DashboardMetrics = {
  ordersChange: number | null;
  ordersCount: number;
  pendingCount: number;
  productsCount: number;
  revenue: string;
  revenueChange: number | null;
};

/** This month against the one before. The last period of the report is this month. */
export const buildDashboardMetrics = (periods: readonly SalesPeriod[], needs: OrderNeeds, productsCount: number): DashboardMetrics => {
  const current = periods.at(-1), previous = periods.at(-2);
  return {
    revenue: current?.sales ?? "0.0000",
    revenueChange: percentageChange(moneyToUnits(current?.sales), moneyToUnits(previous?.sales)),
    productsCount,
    ordersCount: current?.orders ?? 0,
    ordersChange: percentageChange(current?.orders ?? 0, previous?.orders ?? 0),
    pendingCount: orderNeeds.reduce((sum, need) => sum + needs[need], 0),
  };
};
