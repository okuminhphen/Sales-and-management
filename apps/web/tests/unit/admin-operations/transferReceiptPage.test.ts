import { describe, expect, it } from "vitest";

import { normalizeTransferRejectReason, readTransferItems, TRANSFER_STATUS_VIEW } from "../../../src/pages/TransferReceiptPage/TransferReceiptPage";

describe("transfer receipt mapping", () => {
  it("covers the V2 in-transit state and nested product data", () => {
    expect(TRANSFER_STATUS_VIEW.in_transit).toMatchObject({ label: "Đang vận chuyển", status: "warning" });
    expect(readTransferItems([{ productSizeId: "9", quantity: 2, productSize: { product: { name: "Áo" }, size: { name: "M" } } }])).toEqual([{ productSizeId: "9", quantity: 2, name: "Áo", size: "M", note: null }]);
    expect(normalizeTransferRejectReason("  Sai tuyến kho  ")).toBe("Sai tuyến kho");
  });
});
