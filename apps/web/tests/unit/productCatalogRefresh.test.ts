import { describe, expect, it } from "vitest";
import reducer, { fetchProducts } from "../../src/store/slices/productSlice";
import type { ProductDto } from "../../src/types/catalog";

const oldProduct: ProductDto = { id: "1", name: "Old price", categoryId: "1", price: "100.0000", images: [] };
const newProduct: ProductDto = { ...oldProduct, name: "New price", price: "200.0000" };
const loaded = () => {
  const pending = reducer(undefined, fetchProducts.pending("initial", undefined));
  return reducer(pending, fetchProducts.fulfilled([oldProduct], "initial", undefined));
};

describe("catalog refresh ordering", () => {
  it("keeps the most recent catalog when an older read finishes last", () => {
    let state = reducer(loaded(), fetchProducts.pending("old", undefined));
    state = reducer(state, fetchProducts.pending("new", undefined));
    state = reducer(state, fetchProducts.fulfilled([newProduct], "new", undefined));
    state = reducer(state, fetchProducts.fulfilled([oldProduct], "old", undefined));
    expect(state.products).toEqual([newProduct]);
    expect(state.status).toBe("succeeded");
  });

  it("ignores an older read failure after a newer catalog has loaded", () => {
    let state = reducer(loaded(), fetchProducts.pending("old", undefined));
    state = reducer(state, fetchProducts.pending("new", undefined));
    state = reducer(state, fetchProducts.fulfilled([newProduct], "new", undefined));
    state = reducer(state, fetchProducts.rejected(new Error("Old network failure"), "old", undefined));
    expect(state.products).toEqual([newProduct]);
    expect(state.status).toBe("succeeded");
    expect(state.error).toBeNull();
  });
});
