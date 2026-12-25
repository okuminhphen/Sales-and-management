import { describe, expect, it } from "vitest";
import reducer, {
  createOrderThunk,
  updateOrderStatusThunk,
} from "../../src/store/slices/orderSlice";
import type { OrderDto } from "../../src/types/order";

describe("order state", () => {
  it("stores the create receipt separately instead of treating it as an order", () => {
    const receipt = {
      EC: "0",
      EM: "created",
      DT: { orderId: "9", code: "ORD-000009" },
    };

    const state = reducer(
      undefined,
      createOrderThunk.fulfilled(receipt, "request-id", {
        checkoutKey: "checkout:online:1",
        branchId: "2",
        recipientName: "Nguyễn An",
        recipientPhone: "0900000000",
        voucherCode: null,
        items: [{ variantId: "11", quantity: 1 }],
      }),
    );

    expect(state.orders).toEqual([]);
    expect(state.tempOrder).toEqual(receipt);
  });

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
      customerPhone: "0900000000",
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
    const state = reducer(
      undefined,
      updateOrderStatusThunk.fulfilled(order, "request-id", {
        orderId: 9,
        updatedData: { status: "CANCELLED" },
      }),
    );

    expect(state.orders).toEqual([order]);
  });
});
