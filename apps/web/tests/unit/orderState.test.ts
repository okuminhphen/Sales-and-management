import { describe, expect, it } from "vitest";
import reducer, { takeOrderStepThunk } from "../../src/store/slices/orderSlice";
import type { OrderDto } from "../../src/types/order";

describe("order state", () => {
  it("upserts the complete order returned by a status change", () => {
    const order = {
      id: "9",
      code: "ORD-9",
      customerId: "3",
      branchId: "2",
      channel: "online" as const,
      fulfillmentType: "store_pickup" as const,
      fulfillmentStatus: "cancelled" as const,
      orderDate: "2026-09-30T00:00:00.000Z",
      totalPrice: "100.0000",
      subtotalAmount: "100.0000",
      discountAmount: "0.0000",
      shippingFee: "0.0000",
      status: "CANCELLED" as const,
      customerName: "Nguyễn An",
      customerEmail: null,
      customerPhone: "0900000000", paymentMode: null, pickupDueAt: null,
      shipment: null,
      ordersDetails: [{
        id: "10",
        orderId: "9",
        productId: "11",
        skuSnapshot: "SKU-1",
        productName: "Áo",
        choices: [{ code: "size", label: "Cỡ", value: "M" }],
        productImage: null,
        quantity: 1,
        priceAtOrder: "100.0000",
        discountAmount: "0.0000",
        totalPrice: "100.0000",
      }],
    } as unknown as OrderDto;
    const command = { orderId: 9, step: { action: "cancel" as const, reason: "x" } };
    const pending = reducer(undefined, takeOrderStepThunk.pending("request-id", command));
    const state = reducer(pending, takeOrderStepThunk.fulfilled(order, "request-id", command));

    expect(state.orders).toEqual([order]);
  });
});
