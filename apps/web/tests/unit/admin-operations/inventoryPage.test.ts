import { describe, expect, it } from "vitest";

import { filterInventoryRows, mapInventoryRows } from "../../../src/pages/InventoryPage/InventoryPage";

describe("inventory view mapping", () => {
  it("preserves the distinction between physical, reserved and available stock", () => {
    const rows = mapInventoryRows([{ id: "9", sizes: [{ productSizeId: "12", stock: 10, reserved: 7, available: 3 }] }]);
    expect(rows[0]).toMatchObject({ stock: 10, reservedStock: 7, availableStock: 3 });
  });
  it("flattens product sizes without trusting nullable legacy fields", () => {
    const rows = mapInventoryRows([{ id: "9", name: "Áo khoác", price: "125000.0000", images: null, description: null, sizes: [{ productSizeId: "12", sizeName: "M", stock: "4" }] }]);
    expect(rows).toEqual([expect.objectContaining({ productId: "9", sizeName: "M", stock: 4, imageUrl: "", description: "Chưa có mô tả" })]);
    expect(filterInventoryRows(rows, "áo")).toHaveLength(1);
    expect(filterInventoryRows(rows, "XL")).toHaveLength(0);
  });
});
