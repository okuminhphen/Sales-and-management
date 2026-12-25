import { beforeEach, describe, expect, it, vi } from "vitest";
import { getOrdersByUserId } from "../../../src/services/orderService";

const boundary = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("../../../src/middlewares/axiosConfig", () => ({ default: boundary, customerApi: boundary, adminApi: boundary }));

const order = (id: number) => ({
  id: String(id), code: `ORD-${id}`, customerId: "3", branchId: "2", channel: "online",
  fulfillmentType: "store_pickup", fulfillmentStatus: "unfulfilled", orderDate: "2026-10-19T00:00:00.000Z",
  totalPrice: "100.0000", subtotalAmount: "100.0000", discountAmount: "0.0000", shippingFee: "0.0000",
  status: id % 2 ? "PENDING" : "CONFIRMED", customerName: null, customerEmail: null, customerPhone: null, paymentMode: null, pickupDueAt: null,
  shipment: null, ordersDetails: [{
    id: String(id + 1000), orderId: String(id), productId: "11", skuSnapshot: "SKU-11",
    productName: "Historical item", choices: [{ code: "size", label: "Cỡ", value: "M" }], productImage: null, quantity: 1,
    priceAtOrder: "100.0000", discountAmount: "0.0000", totalPrice: "100.0000",
  }],
});
const page = (value: number) => ({ data: {
  EC: 0, EM: "OK", DT: Array.from({ length: value === 1 ? 100 : 5 }, (_, index) => order((value - 1) * 100 + index + 1)),
  pagination: { page: value, limit: 100, totalItems: 105, totalPages: 2 },
} });

describe("customer order pagination and recovery", () => {
  beforeEach(() => { boundary.get.mockReset(); });

  it("ORD02 returns all 105 own orders with their exact snapshots across pagination", async () => {
    boundary.get.mockImplementation(async (_url: string, config: { params: { page: number } }) => page(config.params.page));
    const result = await getOrdersByUserId("3");
    expect(result.data.DT).toHaveLength(105);
    expect(result.data.DT[104]).toMatchObject({ id: "105", totalPrice: "100.0000", status: "PENDING" });
    expect(new Set(result.data.DT.map(value => value.id)).size).toBe(105);
  });

  it("ORD02 rejects a failed later page and recovers a complete list on explicit retry", async () => {
    let failSecondPage = true;
    boundary.get.mockImplementation(async (_url: string, config: { params: { page: number } }) => {
      if (config.params.page === 2 && failSecondPage) throw new Error("Second page temporarily unavailable");
      return page(config.params.page);
    });
    await expect(getOrdersByUserId("3")).rejects.toThrow("Second page temporarily unavailable");
    failSecondPage = false;
    const recovered = await getOrdersByUserId("3");
    expect(recovered.data.DT).toHaveLength(105);
    expect(recovered.data.DT[0].id).toBe("1");
    expect(recovered.data.DT[104].id).toBe("105");
  });
});
