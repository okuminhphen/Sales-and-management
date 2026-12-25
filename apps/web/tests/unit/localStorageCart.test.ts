import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  addToLocalStorageCart,
  clearLocalStorageCart,
  getLocalStorageCart,
  removeFromLocalStorageCart,
  updateLocalStorageCartItem,
} from "../../src/utils/localStorageCart";

describe("guest cart", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(Date, "now").mockReturnValue(1);
    vi.spyOn(Math, "random").mockReturnValue(0.5);
  });

  it("adds to the same line when the SKU is the same", () => {
    addToLocalStorageCart({ productId: "1", productVariantId: "11", quantity: 1 });
    const result = addToLocalStorageCart({ productId: "1", productVariantId: "11", quantity: 2 });

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ quantity: 3, id: "local_1_0.5" });
  });

  it("updates, removes, and clears items", () => {
    const [item] = addToLocalStorageCart({ productId: "1", productVariantId: "11", quantity: 1 });
    expect(updateLocalStorageCartItem(item.id, 4)[0].quantity).toBe(4);
    expect(removeFromLocalStorageCart(item.id)).toEqual([]);

    addToLocalStorageCart({ productId: "3", productVariantId: "12", quantity: 1 });
    clearLocalStorageCart();
    expect(getLocalStorageCart()).toEqual([]);
  });
  it.each([{}, null, [{ id: "x", productId: "1", productVariantId: "11", quantity: -1 }], [{ id: "x", productId: "1", productVariantId: "11", quantity: 1.5 }]])("discards malformed stored carts without crashing: %j", value => {
    localStorage.setItem("guest_cart", JSON.stringify(value));
    expect(getLocalStorageCart()).toEqual([]);
  });
  it("reads a cart saved when a product had only a size, and one without any choice", () => {
    const line = { id: "x", productId: "1", productVariantId: "11", quantity: 1 };
    localStorage.setItem("guest_cart", JSON.stringify([{ ...line, sizeId: "2", sizeName: "M" }, { ...line, id: "y", productVariantId: "12", size: "L" }, { ...line, id: "z", productVariantId: "13" }]));
    const size = (value: string) => [{ code: "size", label: "Cỡ", value }];
    expect(getLocalStorageCart()).toEqual([{ ...line, choices: size("M") }, { ...line, id: "y", productVariantId: "12", choices: size("L") }, { ...line, id: "z", productVariantId: "13" }]);
  });
  it("reports quota failure instead of claiming the item was saved", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => { throw new DOMException("Quota exceeded", "QuotaExceededError"); });
    expect(() => addToLocalStorageCart({ productId: "1", productVariantId: "11", quantity: 1 })).toThrow();
    expect(getLocalStorageCart()).toEqual([]);
  });
  it("rejects invalid quantities before storing guest items", () => {
    expect(() => addToLocalStorageCart({ productId: "1", productVariantId: "11", quantity: NaN })).toThrow();
    expect(() => updateLocalStorageCartItem("x", -2)).toThrow();
  });
});
