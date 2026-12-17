import { describe, expect, it } from "vitest";

import { buildOrderStatusSeries } from "../../../src/components/OrderStatusChart/OrderStatusChart";
import { buildRevenueSeries } from "../../../src/components/RevenueChart/RevenueChart";
import type { OrderDto } from "../../../src/types/order";

const order = (status: OrderDto["status"], date: string, totalPrice = "100000.0000") => ({ status, orderDate: date, totalPrice }) as OrderDto;

describe("admin chart summaries", () => {
  it("keeps exact money aggregation before projecting whole VND for Chart.js", () => {
    const points = buildRevenueSeries([order("COMPLETED", "2026-10-01T00:00:00.000Z"), order("CANCELLED", "2026-10-02T00:00:00.000Z")], new Date("2026-10-15T00:00:00.000Z"));
    expect(points.at(-1)).toMatchObject({ label: "Tháng 10/2026", value: 100000 });
  });

  it("provides a text count for every order status", () => {
    const points = buildOrderStatusSeries([order("PENDING", "2026-10-01"), order("PENDING", "2026-10-02")]);
    expect(points.find((point) => point.status === "PENDING")?.count).toBe(2);
    expect(points).toHaveLength(4);
  });
});
