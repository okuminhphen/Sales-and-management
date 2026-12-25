import { describe, expect, it } from "vitest";

import { filterInventoryRows, mapInventoryRows } from "../../../src/pages/InventoryPage/InventoryPage";

describe("inventory view mapping", () => {
  it("preserves the distinction between physical, reserved and available stock", () => {
    const rows = mapInventoryRows([{ id: "9", variants: [{ productVariantId: "12", choices: [], stock: 10, reserved: 7, available: 3 }] }]);
    expect(rows[0]).toMatchObject({ stock: 10, reservedStock: 7, availableStock: 3, choices: "—" });
  });
  it("names each SKU by its choices and shows its own price", () => {
    const rows = mapInventoryRows([{ id: "9", name: "Áo khoác", images: null, description: null, variants: [{ productVariantId: "12", choices: [{ code: "size", label: "Cỡ", value: "M" }], price: "125000.0000", stock: 4, reserved: 0, available: 4 }] }]);
    expect(rows).toEqual([expect.objectContaining({ productId: "9", variantId: "12", choices: "Cỡ: M", price: "125000.0000", stock: 4, imageUrl: "", description: "Chưa có mô tả" })]);
    expect(filterInventoryRows(rows, "áo")).toHaveLength(1);
    expect(filterInventoryRows(rows, "XL")).toHaveLength(0);
  });
});
