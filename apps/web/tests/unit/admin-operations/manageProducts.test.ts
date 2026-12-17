import { describe, expect, it } from "vitest";

import { buildProductFormData } from "../../../src/components/ManageProducts/Products";

describe("product mutation payload", () => {
  it("preserves V2 metadata, variant and image multipart fields", () => {
    const image = new File(["image"], "shirt.png", { type: "image/png" });
    const payload = buildProductFormData({ categoryId: "8", descriptions: [{ title: "Chất liệu", content: "Linen" }], name: " Áo linen ", price: "129000.0000", selectedSizeIds: ["2", "3"] }, [image]);
    expect(payload.get("name")).toBe("Áo linen");
    expect(payload.get("price")).toBe("129000.0000");
    expect(payload.get("categoryId")).toBe("8");
    expect(JSON.parse(String(payload.get("sizes")))).toEqual([{ sizeId: "2" }, { sizeId: "3" }]);
    expect(payload.get("images")).toBe(image);
  });
});
