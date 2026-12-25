import { describe, expect, it } from "vitest";

import { buildStockRequestPayload, mapInventoryVariants } from "../../../src/pages/StockRequestCreatePage/StockRequestCreatePage";

describe("stock request create mapping", () => {
  it("builds exact branch-scoped item payloads", () => {
    expect(buildStockRequestPayload("2", "1", [{ productVariantId: "9", quantity: "4", note: " gấp " }])).toEqual({ fromBranchId: "2", toBranchId: "1", items: [{ productVariantId: "9", quantity: 4, note: "gấp" }] });
  });

  it("reads variant IDs from the inventory response", () => {
    expect(mapInventoryVariants([{ name: "Áo", variants: [{ productVariantId: "9", choices: [{ code: "size", label: "Cỡ", value: "M" }], stock: 3 }] }, { name: "Bàn", variants: [{ productVariantId: "10", choices: [], stock: 1 }] }])).toEqual([{ id: "9", label: "Áo · Cỡ: M", stock: 3 }, { id: "10", label: "Bàn", stock: 1 }]);
  });
});
