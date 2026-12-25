import { describe, expect, it } from "vitest";
import { firstChoices, fitting, valueState } from "../../../src/components/ProductDetails/skuChoice";

const value = (label: string) => ({ code: label.toLowerCase(), label });
const shirt = {
  options: [{ code: "size", label: "Cỡ", values: [value("M"), value("L"), value("XL")] }, { code: "color", label: "Màu", values: [value("Kem"), value("Đen")] }],
  variants: [
    { id: "1", choices: { size: "m", color: "kem" }, price: "490000.0000", inStock: true },
    { id: "2", choices: { size: "l", color: "kem" }, price: "490000.0000", inStock: false },
    { id: "3", choices: { size: "xl", color: "đen" }, price: "520000.0000", inStock: true },
  ],
};
const ids = (picked: Record<string, string>) => fitting(shirt.variants, picked).map(({ id }) => id);

describe("choosing one SKU", () => {
  it("narrows the SKUs down with every choice", () => {
    expect(ids({})).toEqual(["1", "2", "3"]);
    expect(ids({ color: "kem" })).toEqual(["1", "2"]);
    expect(ids({ color: "kem", size: "m" })).toEqual(["1"]);
  });

  it("tells a sold out combination from one the shop does not make", () => {
    const beside = (size: string) => valueState(shirt.variants, { color: "kem" }, "size", size);
    expect([beside("m"), beside("l"), beside("xl")]).toEqual(["ready", "soldOut", "none"]);
    // A value is judged beside the other choices, not beside the value it would replace.
    expect(valueState(shirt.variants, { color: "kem", size: "m" }, "size", "l")).toBe("soldOut");
    expect(valueState(shirt.variants, {}, "size", "l")).toBe("soldOut");
  });

  it("makes the only possible choice for the customer", () => {
    expect(firstChoices(shirt)).toEqual({});
    expect(firstChoices({ ...shirt, options: [shirt.options[0], { ...shirt.options[1], values: [value("Kem")] }] })).toEqual({ color: "kem" });
    expect(firstChoices({ options: [] })).toEqual({});
  });
});
