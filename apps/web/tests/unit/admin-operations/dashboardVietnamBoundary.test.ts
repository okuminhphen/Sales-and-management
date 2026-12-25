import { afterEach, describe, expect, it, vi } from "vitest";

import { buildDashboardMetrics } from "../../../src/pages/AdminPage/dashboard-mappers";
import type { OrderDto } from "../../../src/types/order";

const order = (id: string, orderDate: string, totalPrice: string): OrderDto => ({
  id, code: `ORD-${id}`, customerId: "2", branchId: "3", channel: "online",
  fulfillmentType: "store_pickup", fulfillmentStatus: "completed", orderDate, totalPrice,
  subtotalAmount: totalPrice, discountAmount: "0.0000", shippingFee: "0.0000",
  status: "COMPLETED", customerName: "Test", customerEmail: null, customerPhone: null, paymentMode: null, pickupDueAt: null,
  shipment: null, ordersDetails: [],
} as unknown as OrderDto);

describe("Vietnam dashboard reporting calendar (DASH03)", () => {
  afterEach(() => { vi.unstubAllEnvs(); });

  it("counts Vietnamese October boundary revenue exactly even when the host calendar is UTC", () => {
    vi.stubEnv("TZ", "UTC");
    const metrics = buildDashboardMetrics([
      order("1", "2026-09-30T17:00:00.000Z", "999999999999999.9999"),
      order("2", "2026-09-30T16:59:59.000Z", "0.0001"),
    ], 12, new Date("2026-10-01T00:00:00.000Z"));
    expect(metrics.ordersCount).toBe(1);
    expect(metrics.revenue).toBe("999999999999999.9999");
  });
});
