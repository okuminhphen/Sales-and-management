import { beforeEach, describe, expect, it, vi } from "vitest";
import { logout, setUser } from "../../src/store/slices/userSlice";
import { loginAdmin, logoutAdmin } from "../../src/store/slices/adminSlice";
import { addToCartAsync, fetchCart } from "../../src/store/slices/cartSlice";
import { fetchOrdersUserThunk } from "../../src/store/slices/orderSlice";
import { fetchInventoryByBranch } from "../../src/store/slices/inventorySlice";
import { fetchEmployeesByBranchThunk } from "../../src/store/slices/employeeSlice";
import { fetchTransferReceipts } from "../../src/store/slices/transferReceiptSlice";
import type { AdminSession, UserSession } from "../../src/types/auth";
import type { OrderDto } from "../../src/types/order";
import type { CartItem } from "../../src/utils/localStorageCart";

const customer = {
  accountId: "17", customerId: "21", userId: "21", token: "customer-token",
  email: "customer@example.test", userRole: { name: "CUSTOMER" },
} as UserSession;
const admin = {
  accountId: "29", adminId: "29", employeeId: null, token: "admin-token",
  role: "SUPER_ADMIN", roleGrants: [{ roleCode: "SUPER_ADMIN", scope: { type: "global" } }], branchId: null,
} as AdminSession;
const cart: CartItem[] = [{
  id: "31", productId: "11", productVariantId: "111", quantity: 2, price: "129000.0000",
}];
const order = {
  id: "9", code: "ORD-9", customerId: "21", branchId: "2", channel: "online",
  fulfillmentType: "store_pickup", fulfillmentStatus: "cancelled", orderDate: "2026-09-30T00:00:00.000Z",
  totalPrice: "100.0000", subtotalAmount: "100.0000", discountAmount: "0.0000", shippingFee: "0.0000",
  status: "CANCELLED", customerName: "Nguyễn An", customerEmail: null, customerPhone: "0900000000", paymentMode: null, pickupDueAt: null,
  shipment: null, ordersDetails: [{
    id: "10", orderId: "9", productId: "11", skuSnapshot: "SKU-1", productName: "Áo", choices: [{ code: "size", label: "Cỡ", value: "M" }],
    productImage: null, quantity: 1, priceAtOrder: "100.0000", discountAmount: "0.0000", totalPrice: "100.0000",
  }],
} as unknown as OrderDto;

describe("Redux private data follows the owning session", () => {
  let store: (typeof import("../../src/store/store"))["default"];
  beforeEach(async () => {
    sessionStorage.clear();
    localStorage.clear();
    vi.resetModules();
    store = (await import("../../src/store/store")).default;
    store.dispatch(setUser(customer));
    store.dispatch(loginAdmin.pending("admin-login", { username: "admin", password: "test-only" }));
    store.dispatch(loginAdmin.fulfilled(admin, "admin-login", { username: "admin", password: "test-only" }));
  });

  it("clears customer cart and orders on logout while retaining the admin session", () => {
    store.dispatch(addToCartAsync.pending("cart-add", cart[0]));
    store.dispatch(addToCartAsync.fulfilled(cart, "cart-add", cart[0]));
    store.dispatch(fetchOrdersUserThunk.pending("customer-orders", undefined));
    store.dispatch(fetchOrdersUserThunk.fulfilled([order], "customer-orders", undefined));
    expect(store.getState().cart.cartItems).toHaveLength(1);
    expect(store.getState().orders.orders).toHaveLength(1);

    store.dispatch(logout());

    expect(store.getState().cart.cartItems).toEqual([]);
    expect(store.getState().cart.totalQuantity).toBe(0);
    expect(store.getState().orders.orders).toEqual([]);
    expect(store.getState().user.currentUser).toBeNull();
    expect(store.getState().admin.adminInfo).toEqual(admin);
    expect(store.getState().admin.isAuthenticated).toBe(true);
  });

  it("clears admin inventory, employees and transfers while retaining the customer session", () => {
    store.dispatch(fetchInventoryByBranch.pending("inventory", "2"));
    store.dispatch(fetchInventoryByBranch.fulfilled([{ id: "41", quantity: 3 }], "inventory", "2"));
    store.dispatch(fetchEmployeesByBranchThunk.pending("employees", "2"));
    store.dispatch(fetchEmployeesByBranchThunk.fulfilled([{
      id: "51", accountId: null, branchId: "2", code: "EMP-51", fullName: "Private Employee",
      position: null, phone: null, email: null, salary: "7500000.0000", status: "active", hiredAt: null,
    }], "employees", "2"));
    store.dispatch(fetchTransferReceipts.pending("transfers", undefined));
    store.dispatch(fetchTransferReceipts.fulfilled([{ id: "61", status: "approved" }], "transfers", undefined));
    expect(store.getState().inventory.items).toHaveLength(1);
    expect(store.getState().employee.employees).toHaveLength(1);
    expect(store.getState().transferReceipt.receipts).toHaveLength(1);

    store.dispatch(logoutAdmin());

    expect(store.getState().inventory.items).toEqual([]);
    expect(store.getState().employee.employees).toEqual([]);
    expect(store.getState().transferReceipt.receipts).toEqual([]);
    expect(store.getState().admin.adminInfo).toBeNull();
    expect(store.getState().user.currentUser).toEqual(customer);
    expect(store.getState().user.isAuthenticated).toBe(true);
  });

  it("ignores a late cart response started under the logged-out customer", () => {
    store.dispatch(fetchCart.pending("old-customer-request", undefined));
    store.dispatch(logout());

    store.dispatch(fetchCart.fulfilled(cart, "old-customer-request", undefined));

    expect(store.getState().cart.cartItems).toEqual([]);
    expect(store.getState().cart.totalQuantity).toBe(0);
    expect(store.getState().user.isAuthenticated).toBe(false);
    expect(store.getState().admin.isAuthenticated).toBe(true);
  });
});
