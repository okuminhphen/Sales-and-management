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

  it("adds and merges the same product and size", () => {
    addToLocalStorageCart({ productId: "1", sizeId: "2", productVariantId: "11", quantity: 1 });
    const result = addToLocalStorageCart({ productId: "1", sizeId: "2", productVariantId: "11", quantity: 2 });

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ quantity: 3, id: "local_1_0.5" });
  });

  it("updates, removes, and clears items", () => {
    const [item] = addToLocalStorageCart({ productId: "1", sizeId: "2", productVariantId: "11", quantity: 1 });
    expect(updateLocalStorageCartItem(item.id, 4)[0].quantity).toBe(4);
    expect(removeFromLocalStorageCart(item.id)).toEqual([]);

    addToLocalStorageCart({ productId: "3", sizeId: "4", productVariantId: "12", quantity: 1 });
    clearLocalStorageCart();
    expect(getLocalStorageCart()).toEqual([]);
  });
  it.each([{}, null, [{ id: "x", productId: "1", productVariantId: "11", quantity: -1 }], [{ id: "x", productId: "1", productVariantId: "11", quantity: 1.5 }]])("discards malformed stored carts without crashing: %j", value => {
    localStorage.setItem("guest_cart", JSON.stringify(value));
    expect(getLocalStorageCart()).toEqual([]);
  });
  it("reports quota failure instead of claiming the item was saved", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => { throw new DOMException("Quota exceeded", "QuotaExceededError"); });
    expect(() => addToLocalStorageCart({ productId: "1", productVariantId: "11", sizeId: "2", quantity: 1 })).toThrow();
    expect(getLocalStorageCart()).toEqual([]);
  });
  it("rejects invalid quantities before storing guest items", () => {
    expect(() => addToLocalStorageCart({ productId: "1", productVariantId: "11", quantity: NaN })).toThrow();
    expect(() => updateLocalStorageCartItem("x", -2)).toThrow();
  });
});
