import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import AdminPage from "../../../src/pages/AdminPage/AdminPage";
import adminReducer, { loginAdmin } from "../../../src/store/slices/adminSlice";
import productReducer from "../../../src/store/slices/productSlice";
import orderReducer from "../../../src/store/slices/orderSlice";
import { getProducts } from "../../../src/services/productService";
import { fetchAllOrders } from "../../../src/services/orderService";

vi.mock("../../../src/components/AdminLeftNavbar/AdminLeftNavbar", () => ({ default: () => null }));
vi.mock("../../../src/components/AdminTopNavbar/AdminTopNavbar", () => ({ default: () => null }));
vi.mock("../../../src/components/RevenueChart/RevenueChart", () => ({ default: () => null }));
vi.mock("../../../src/components/OrderStatusChart/OrderStatusChart", () => ({ default: () => null }));
vi.mock("../../../src/services/productService", () => ({ getProducts: vi.fn(), createNewProduct: vi.fn(), deleteProduct: vi.fn(), updateProductAPI: vi.fn() }));
vi.mock("../../../src/services/orderService", () => ({
  fetchAllOrders: vi.fn(), fetchOrdersByBranch: vi.fn(), createOrder: vi.fn(), deleteOrder: vi.fn(), getOrder: vi.fn(), getOrdersByUserId: vi.fn(), updateOrderStatus: vi.fn(),
}));

describe("dashboard partial-load recovery through real Redux (DASH02)", () => {
  beforeEach(() => { vi.clearAllMocks(); sessionStorage.clear(); });

  it("shows an error for a failed order read and retries both resources before rendering KPIs", async () => {
    vi.mocked(getProducts).mockResolvedValue({ data: { EC: 0, DT: [{ id: "73", name: "Áo", price: "100.0000" }] } } as never);
    vi.mocked(fetchAllOrders).mockRejectedValueOnce(new Error("Unavailable"))
      .mockResolvedValueOnce({ data: { EC: 0, DT: [] } } as never);
    const store = configureStore({ reducer: { admin: adminReducer, product: productReducer, orders: orderReducer } });
    store.dispatch(loginAdmin.fulfilled({ accountId: "1", userId: "1", token: "test", role: "SUPER_ADMIN", branchId: null } as never, "login", { username: "admin", password: "unused" }));
    render(<Provider store={store}><MemoryRouter><AdminPage /></MemoryRouter></Provider>);
    expect(await screen.findByText("Không tải được dashboard")).toBeVisible();
    expect(screen.queryByRole("region", { name: "Chỉ số chính" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(await screen.findByRole("heading", { name: "Tình hình kinh doanh" })).toBeVisible();
    await waitFor(() => expect(store.getState().orders.status).toBe("succeeded"));
    expect(store.getState().product.products).toHaveLength(1);
    expect(store.getState().product.status).toBe("succeeded");
    expect(getProducts).toHaveBeenCalledTimes(2);
    expect(fetchAllOrders).toHaveBeenCalledTimes(2);
  });
});
