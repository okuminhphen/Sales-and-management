import { configureStore } from "@reduxjs/toolkit";
import { fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import OrderDetailsPage from "../../../src/components/OrderDetailsPage/OrderDetailsPage";
import orderReducer from "../../../src/store/slices/orderSlice";
import type { OrderDto } from "../../../src/types/order";

const boundary = vi.hoisted(() => ({ getOrder: vi.fn() }));
vi.mock("../../../src/services/orderService", async importOriginal => ({
  ...await importOriginal<typeof import("../../../src/services/orderService")>(), ...boundary,
}));

describe("order detail media recovery", () => {
  it("ORD03 replaces a failed historical product image with an accessible fallback", async () => {
    const order = {
      id: "9", code: "ORD-9", customerId: "3", branchId: "2", channel: "online",
      fulfillmentType: "store_pickup", fulfillmentStatus: "preparing", orderDate: "2026-10-19T00:00:00Z",
      totalPrice: "150000.0000", subtotalAmount: "150000.0000", discountAmount: "0.0000", shippingFee: "0.0000",
      status: "CONFIRMED", customerName: "Customer", customerEmail: null, customerPhone: null, paymentMode: null, pickupDueAt: null, shipment: null,
      ordersDetails: [{ id: "10", orderId: "9", productId: "11", skuSnapshot: "SKU-1", productName: "Áo linen",
        choices: [{ code: "size", label: "Cỡ", value: "M" }], productImage: [{ url: "/missing-order-image.jpg" }], quantity: 1,
        priceAtOrder: "150000.0000", discountAmount: "0.0000", totalPrice: "150000.0000" }],
    } as unknown as OrderDto;
    boundary.getOrder.mockResolvedValue({ data: { EC: 0, EM: "OK", DT: order } });
    const store = configureStore({ reducer: { orders: orderReducer, user: () => ({ currentUser: null }) } });
    render(<Provider store={store}><MemoryRouter initialEntries={["/orders/details/9"]}><Routes>
      <Route path="/orders/details/:orderId" element={<OrderDetailsPage />} />
    </Routes></MemoryRouter></Provider>);

    const image = await screen.findByRole("img", { name: "Áo linen" });
    fireEvent.error(image);
    expect(screen.queryByRole("img", { name: "Áo linen" })).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Không có ảnh sản phẩm" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Đơn hàng ORD-9" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Hủy đơn hàng" })).not.toBeInTheDocument();
  });
});
