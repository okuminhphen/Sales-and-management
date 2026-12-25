import { describe, expect, it } from "vitest";
import inventoryReducer, { clearInventoryState, fetchInventoryByBranch, setSelectedBranchId } from "../../src/store/slices/inventorySlice";
import employeeReducer, { createEmployeeThunk, fetchEmployeesByBranchThunk } from "../../src/store/slices/employeeSlice";
import orderReducer, { fetchOrderDetailThunk, fetchOrdersThunk, updateAdminOrderStatusThunk } from "../../src/store/slices/orderSlice";
import transferReducer, { clearSelectedReceipt, fetchTransferReceiptDetail } from "../../src/store/slices/transferReceiptSlice";
import stockReducer, { approveStockRequestThunk, fetchPendingStockRequests } from "../../src/store/slices/stockRequestSlice";
import type { EmployeeDto } from "../../src/types/organization";
import type { OrderDto } from "../../src/types/order";
import type { StockRequestDto, TransferReceiptDto } from "../../src/types/inventory";

const employee = (id: string, branchId: string): EmployeeDto => ({
  id, branchId, code: `EMP-${id}`, fullName: `Employee ${id}`, accountId: null,
  position: null, phone: null, email: null, salary: null, status: "active", hiredAt: null,
});
const order = (id: string, status: OrderDto["status"], branchId = "2"): OrderDto => ({
  id, status, branchId, code: `ORD-${id}`, customerId: "4", channel: "online",
  fulfillmentType: "store_pickup", fulfillmentStatus: "unfulfilled", orderDate: "2026-10-19T00:00:00Z",
  totalPrice: "100.0000", subtotalAmount: "100.0000", discountAmount: "0.0000", shippingFee: "0.0000",
  customerName: "Customer", customerEmail: null, customerPhone: null, paymentMode: null, pickupDueAt: null, shipment: null, ordersDetails: [{
    id: "11", orderId: id, productId: "12", skuSnapshot: "SKU-12", productName: "Historical item", choices: [{ code: "size", label: "Cỡ", value: "M" }],
    productImage: null, quantity: 1, priceAtOrder: "100.0000", discountAmount: "0.0000", totalPrice: "100.0000",
  }],
} as OrderDto);
const receipt = (id: string): TransferReceiptDto => ({ id, status: "approved", fromBranchId: "2", toBranchId: "3", items: [] });

describe("resource context races in inventory, employees, orders and transfers", () => {
  it("INV03 keeps branch B balances when the older branch A read completes last", () => {
    let state = inventoryReducer(undefined, setSelectedBranchId("2"));
    state = inventoryReducer(state, fetchInventoryByBranch.pending("A", "2"));
    state = inventoryReducer(state, setSelectedBranchId("3"));
    state = inventoryReducer(state, fetchInventoryByBranch.pending("B", "3"));
    state = inventoryReducer(state, fetchInventoryByBranch.fulfilled([{ id: "B", stock: 8 }], "B", "3"));
    state = inventoryReducer(state, fetchInventoryByBranch.fulfilled([{ id: "A", stock: 1 }], "A", "2"));
    expect(state.selectedBranchId).toBe("3");
    expect(state.items).toEqual([{ id: "B", stock: 8 }]);
    expect(state.status).toBe("succeeded");
  });

  it("INV03 ignores failure from branch A after branch B has loaded successfully", () => {
    let state = inventoryReducer(undefined, fetchInventoryByBranch.pending("A", "2"));
    state = inventoryReducer(state, fetchInventoryByBranch.pending("B", "3"));
    state = inventoryReducer(state, fetchInventoryByBranch.fulfilled([{ id: "B" }], "B", "3"));
    state = inventoryReducer(state, fetchInventoryByBranch.rejected(null, "A", "2", "Branch A unavailable"));
    expect(state.status).toBe("succeeded");
    expect(state.error).toBeNull();
    expect(state.items).toEqual([{ id: "B" }]);
  });

  it("INV03 does not restore inventory after the branch context is cleared", () => {
    let state = inventoryReducer(undefined, fetchInventoryByBranch.pending("A", "2"));
    state = inventoryReducer(state, clearInventoryState());
    state = inventoryReducer(state, fetchInventoryByBranch.fulfilled([{ id: "A" }], "A", "2"));
    expect(state.items).toEqual([]);
    expect(state.status).toBe("idle");
  });

  it("ORG04 keeps branch B employees when branch A responds late", () => {
    let state = employeeReducer(undefined, fetchEmployeesByBranchThunk.pending("A", "2"));
    state = employeeReducer(state, fetchEmployeesByBranchThunk.pending("B", "3"));
    state = employeeReducer(state, fetchEmployeesByBranchThunk.fulfilled([employee("6", "3")], "B", "3"));
    state = employeeReducer(state, fetchEmployeesByBranchThunk.fulfilled([employee("5", "2")], "A", "2"));
    expect(state.employees).toEqual([employee("6", "3")]);
  });

  it("ORG04 does not insert an employee created in branch A into the newly opened branch B", () => {
    const created = employee("5", "2");
    const input = { ...created };
    let state = employeeReducer(undefined, fetchEmployeesByBranchThunk.pending("A", "2"));
    state = employeeReducer(state, createEmployeeThunk.pending("create-A", input));
    state = employeeReducer(state, fetchEmployeesByBranchThunk.pending("B", "3"));
    state = employeeReducer(state, fetchEmployeesByBranchThunk.fulfilled([employee("6", "3")], "B", "3"));
    state = employeeReducer(state, createEmployeeThunk.fulfilled(created, "create-A", input));
    expect(state.employees).toEqual([employee("6", "3")]);
  });

  it("AORD01 keeps the current branch order list after an earlier branch read completes", () => {
    const a = { role: "BRANCH_MANAGER", branchId: "2" };
    const b = { role: "BRANCH_MANAGER", branchId: "3" };
    let state = orderReducer(undefined, fetchOrdersThunk.pending("A", a));
    state = orderReducer(state, fetchOrdersThunk.pending("B", b));
    state = orderReducer(state, fetchOrdersThunk.fulfilled([order("8", "PENDING", "3")], "B", b));
    state = orderReducer(state, fetchOrdersThunk.fulfilled([order("7", "PENDING", "2")], "A", a));
    expect(state.orders.map(value => value.id)).toEqual(["8"]);
  });

  it("AORD03 does not replace a confirmed order with a detail snapshot requested before confirmation", () => {
    const update = { orderId: "7", updatedData: { status: "CONFIRMED" as const } };
    let state = orderReducer(undefined, fetchOrderDetailThunk.pending("detail-before-update", "7"));
    state = orderReducer(state, updateAdminOrderStatusThunk.pending("update", update));
    state = orderReducer(state, updateAdminOrderStatusThunk.fulfilled(order("7", "CONFIRMED"), "update", update));
    state = orderReducer(state, fetchOrderDetailThunk.fulfilled(order("7", "PENDING"), "detail-before-update", "7"));
    expect(state.orders.find(value => value.id === "7")?.status).toBe("CONFIRMED");
  });

  it("AORD03 does not resurrect a pending order from a list snapshot requested before its cancellation", () => {
    const query = { role: "SUPER_ADMIN", branchId: null };
    const update = { orderId: "7", updatedData: { status: "CANCELLED" as const } };
    let state = orderReducer(undefined, fetchOrdersThunk.pending("list-before-update", query));
    state = orderReducer(state, updateAdminOrderStatusThunk.pending("cancel", update));
    state = orderReducer(state, updateAdminOrderStatusThunk.fulfilled(order("7", "CANCELLED"), "cancel", update));
    state = orderReducer(state, fetchOrdersThunk.fulfilled([order("7", "PENDING")], "list-before-update", query));
    expect(state.orders.find(value => value.id === "7")?.status).toBe("CANCELLED");
  });

  it("TRF04 keeps detail B when a slower receipt A response arrives last", () => {
    let state = transferReducer(undefined, fetchTransferReceiptDetail.pending("A", "7"));
    state = transferReducer(state, fetchTransferReceiptDetail.pending("B", "8"));
    state = transferReducer(state, fetchTransferReceiptDetail.fulfilled(receipt("8"), "B", "8"));
    state = transferReducer(state, fetchTransferReceiptDetail.fulfilled(receipt("7"), "A", "7"));
    expect(state.selectedReceipt?.id).toBe("8");
  });

  it("TRF04 ignores a late detail failure once the newly selected receipt has loaded", () => {
    let state = transferReducer(undefined, fetchTransferReceiptDetail.pending("A", "7"));
    state = transferReducer(state, fetchTransferReceiptDetail.pending("B", "8"));
    state = transferReducer(state, fetchTransferReceiptDetail.fulfilled(receipt("8"), "B", "8"));
    state = transferReducer(state, fetchTransferReceiptDetail.rejected(null, "A", "7", "Receipt A unavailable"));
    expect(state.error).toBeNull();
    expect(state.selectedReceipt?.id).toBe("8");
  });

  it("TRF04 does not reopen a receipt detail that has been explicitly cleared", () => {
    let state = transferReducer(undefined, fetchTransferReceiptDetail.pending("A", "7"));
    state = transferReducer(state, clearSelectedReceipt());
    state = transferReducer(state, fetchTransferReceiptDetail.fulfilled(receipt("7"), "A", "7"));
    expect(state.selectedReceipt).toBeNull();
  });

  it("REQ02 does not restore an approved request from an earlier pending-list snapshot", () => {
    const request: StockRequestDto = { id: "7", code: "REQ-7", status: "pending", fromBranchId: "2", toBranchId: "3", createdBy: "4" };
    let state = stockReducer(undefined, fetchPendingStockRequests.pending("old-list"));
    state = stockReducer(state, approveStockRequestThunk.pending("approve", "7"));
    state = stockReducer(state, approveStockRequestThunk.fulfilled("7", "approve", "7"));
    state = stockReducer(state, fetchPendingStockRequests.fulfilled([request], "old-list"));
    expect(state.requests).toEqual([]);
  });
});
