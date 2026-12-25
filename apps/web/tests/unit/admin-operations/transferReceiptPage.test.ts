import { describe, expect, it } from "vitest";

import { normalizeTransferRejectReason, readTransferItems, TRANSFER_STATUS_VIEW } from "../../../src/pages/TransferReceiptPage/TransferReceiptPage";

describe("transfer receipt mapping", () => {
  it("covers the V2 in-transit state and nested product data", () => {
    expect(TRANSFER_STATUS_VIEW.in_transit).toMatchObject({ label: "Đang vận chuyển", status: "warning" });
    expect(readTransferItems([{ productVariantId: "9", quantity: 2, product: { id: "1", name: "Áo" }, choices: [{ code: "size", label: "Cỡ", value: "M" }] }])).toEqual([{ productVariantId: "9", quantity: 2, name: "Áo · Cỡ: M", note: null }]);
    expect(normalizeTransferRejectReason("  Sai tuyến kho  ")).toBe("Sai tuyến kho");
  });
});
