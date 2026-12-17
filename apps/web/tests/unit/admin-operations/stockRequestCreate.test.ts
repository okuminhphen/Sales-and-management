import { describe, expect, it } from "vitest";

import { buildStockRequestPayload, mapInventoryVariants } from "../../../src/pages/StockRequestCreatePage/StockRequestCreatePage";

describe("stock request create mapping", () => {
  it("builds exact branch-scoped item payloads", () => {
    expect(buildStockRequestPayload("2", "1", [{ productSizeId: "9", quantity: "4", note: " gấp " }])).toEqual({ fromBranchId: "2", toBranchId: "1", items: [{ productSizeId: "9", quantity: 4, note: "gấp" }] });
  });

  it("reads variant IDs from the inventory response", () => {
    expect(mapInventoryVariants([{ name: "Áo", sizes: [{ productSizeId: "9", sizeName: "M", stock: "3" }] }])).toEqual([{ id: "9", label: "Áo · M", stock: 3 }]);
  });
});
