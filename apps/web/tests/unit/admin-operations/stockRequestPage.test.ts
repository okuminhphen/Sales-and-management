import { describe, expect, it } from "vitest";

import {
  buildStockRequestUpdatePayload,
  readRequestHistories,
  readRequestItems,
  STOCK_REQUEST_STATUS,
} from "../../../src/pages/StockRequestPage/StockRequestPage";

describe("stock request list mapping", () => {
  it("accepts only valid request item rows and maps typed statuses", () => {
    expect(readRequestItems([{ productSizeId: "9", quantity: 3, note: null }, { productSizeId: 2, quantity: 0 }])).toEqual([{ productSizeId: "9", quantity: 3, note: null }]);
    expect(STOCK_REQUEST_STATUS.pending).toMatchObject({ label: "Chờ duyệt", status: "warning" });
  });

  it("builds the exact pending update payload and normalizes blank notes", () => {
    expect(buildStockRequestUpdatePayload("2", [
      { productSizeId: "91", quantity: "4", note: "  ưu tiên  " },
      { productSizeId: "92", quantity: "2", note: "" },
    ])).toEqual({
      toBranchId: "2",
      items: [
        { productSizeId: "91", quantity: 4, note: "ưu tiên" },
        { productSizeId: "92", quantity: 2, note: null },
      ],
    });
  });

  it("ignores malformed history rows", () => {
    expect(readRequestHistories([
      { action: "CREATED", note: null, createdAt: "2026-10-01T00:00:00.000Z" },
      { action: 1 },
    ])).toEqual([{ action: "CREATED", note: null, createdAt: "2026-10-01T00:00:00.000Z" }]);
  });
});
