import { parseV2Money } from "../../services/database-v2.contract";
import type { OrderDto } from "../../types/order";
import { reportingMonth } from "../../utils/reportingMonth";

const MONEY_SCALE = 10_000n;

const moneyToUnits = (value: unknown): bigint => {
  const money = parseV2Money(value);
  return money ? BigInt(money.replace(".", "")) : 0n;
};

const unitsToMoney = (units: bigint): string =>
  `${units / MONEY_SCALE}.${(units % MONEY_SCALE).toString().padStart(4, "0")}`;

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

export const buildDashboardMetrics = (
  orders: readonly OrderDto[],
  productsCount: number,
  now = new Date(),
): DashboardMetrics => {
  const currentKey = reportingMonth(now);
  const previousKey = currentKey === null ? null : currentKey - 1;
  const currentOrders = orders.filter((order) => currentKey !== null && reportingMonth(new Date(order.orderDate)) === currentKey);
  const previousOrders = orders.filter((order) => previousKey !== null && reportingMonth(new Date(order.orderDate)) === previousKey);
  const completedCurrent = currentOrders.filter((order) => order.status === "COMPLETED");
  const completedPrevious = previousOrders.filter((order) => order.status === "COMPLETED");
  const revenue = completedCurrent.reduce((sum, order) => sum + moneyToUnits(order.totalPrice), 0n);
  const previousRevenue = completedPrevious.reduce((sum, order) => sum + moneyToUnits(order.totalPrice), 0n);

  return {
    revenue: unitsToMoney(revenue),
    revenueChange: percentageChange(revenue, previousRevenue),
    productsCount,
    ordersCount: currentOrders.length,
    ordersChange: percentageChange(currentOrders.length, previousOrders.length),
    pendingCount: orders.filter((order) => order.status === "PENDING").length,
  };
};
