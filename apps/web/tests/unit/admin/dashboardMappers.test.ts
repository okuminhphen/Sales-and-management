import { describe, expect, it } from "vitest";

import { buildDashboardMetrics } from "../../../src/pages/AdminPage/dashboard-mappers";
import type { OrderDto } from "../../../src/types/order";

const order = (overrides: Record<string, unknown>): OrderDto => ({
  id: "1", code: "ORD-1", customerId: "2", branchId: "3", channel: "online",
  fulfillmentType: "store_pickup", fulfillmentStatus: "preparing",
  orderDate: "2026-10-01T00:00:00.000Z", totalPrice: "100000.0000",
  subtotalAmount: "100000.0000", discountAmount: "0.0000", shippingFee: "0.0000",
  status: "COMPLETED", customerName: "An", customerEmail: null,
  customerPhone: null, paymentMode: null, pickupDueAt: null, shipment: null, ordersDetails: [], ...overrides,
} as unknown as OrderDto);

describe("dashboard mappers", () => {
  it("aggregates decimal money exactly and scopes comparisons to calendar months", () => {
    const metrics = buildDashboardMetrics([
      order({ id: "1", totalPrice: "100000.5000", orderDate: "2026-10-01T00:00:00.000Z" }),
      order({ id: "2", totalPrice: "200000.5000", orderDate: "2026-10-02T00:00:00.000Z" }),
      order({ id: "3", totalPrice: "150000.0000", orderDate: "2026-09-15T00:00:00.000Z" }),
      order({ id: "4", status: "PENDING", orderDate: "2026-10-03T00:00:00.000Z" }),
    ], 12, new Date("2026-10-15T00:00:00.000Z"));

    expect(metrics.revenue).toBe("300001.0000");
    expect(metrics.revenueChange).toBe(100);
    expect(metrics.ordersCount).toBe(3);
    expect(metrics.pendingCount).toBe(1);
    expect(metrics.productsCount).toBe(12);
  });
});
