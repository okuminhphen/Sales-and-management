import { configureStore } from "@reduxjs/toolkit";
import { beforeEach, describe, expect, it, vi } from "vitest";
import cartReducer, { addToCartAsync, fetchCart, updateCartItemQuantityAsync } from "../../src/store/slices/cartSlice";
import { cartLineTotal, cartTotal } from "../../src/utils/cartMoney";

const api = vi.hoisted(() => ({ readCompleteCart: vi.fn(), addItemToCart: vi.fn(), updateItemInCart: vi.fn(), deleteItemInCart: vi.fn() }));
vi.mock("../../src/services/cartRead", () => ({ readCompleteCart: api.readCompleteCart }));
vi.mock("../../src/services/cartService", () => api);
const line = (quantity = 1) => ({ id: "10", productId: "1", productVariantId: "11", choices: [{ code: "size", label: "Cỡ", value: "M" }], quantity, name: "Áo", price: "0.1001", images: [], catalogActive: true });
const input = { productId: "1", productVariantId: "11", quantity: 2 };
const makeStore = () => configureStore({ reducer: { cart: cartReducer, user: () => ({ currentUser: { userId: "21" } as never }) } });
describe("cart consistency and retry", () => {
  beforeEach(() => { vi.resetAllMocks(); sessionStorage.clear(); localStorage.clear(); });
  it("keeps exact fractional and large totals", () => {
    expect(cartLineTotal("999999999999999.9999", 99)).toBe("98999999999999999.9901");
    expect(cartTotal([{ price: "0.1001", quantity: 3 }, { price: "0.2002", quantity: 2 }])).toBe("0.7007");
  });
  it("reconciles a committed add after refresh fails without repeating the increment", async () => {
    const store = makeStore();
    api.readCompleteCart.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error("refresh offline")).mockResolvedValue([line(2)]);
    api.addItemToCart.mockResolvedValue({ data: { EC: 0 } });
    await store.dispatch(addToCartAsync(input));
    await store.dispatch(addToCartAsync(input)).unwrap();
    expect(api.addItemToCart).toHaveBeenCalledTimes(1);
    expect(store.getState().cart.cartItems[0].quantity).toBe(2);
  });
  it("does not resend an uncertain POST, even after the service module is reloaded", async () => {
    const store = makeStore();
    api.readCompleteCart.mockResolvedValue([]);
    api.addItemToCart.mockRejectedValue(new Error("lost acknowledgement"));
    await store.dispatch(addToCartAsync(input));
    vi.resetModules();
    const reloaded = await import("../../src/store/slices/cartSlice");
    await store.dispatch(reloaded.addToCartAsync(input));
    expect(api.addItemToCart).toHaveBeenCalledTimes(1);
    expect(store.getState().cart.error).toMatch(/chưa rõ|chưa xác nhận/i);
  });
  it("serializes cart writes and reads so a late read cannot restore the old quantity", async () => {
    const store = makeStore(); let resolveRead!: (rows: ReturnType<typeof line>[]) => void;
    api.readCompleteCart.mockImplementationOnce(() => new Promise(resolve => { resolveRead = resolve; })).mockResolvedValue([line(5)]);
    api.updateItemInCart.mockResolvedValue({ data: { EC: 0 } });
    const read = store.dispatch(fetchCart());
    await vi.waitFor(() => expect(resolveRead).toBeTypeOf("function"));
    const write = store.dispatch(updateCartItemQuantityAsync({ cartProductSizeId: "10", quantity: 5 }));
    expect(api.updateItemInCart).not.toHaveBeenCalled();
    resolveRead([line(1)]); await read; await write;
    expect(store.getState().cart.cartItems[0].quantity).toBe(5);
  });
  it("does not send a queued command after its session changes", async () => {
    const store = makeStore(); let resolveRead!: (rows: ReturnType<typeof line>[]) => void;
    sessionStorage.setItem("token", "first");
    api.readCompleteCart.mockImplementationOnce(() => new Promise(resolve => { resolveRead = resolve; }));
    const first = store.dispatch(fetchCart());
    await vi.waitFor(() => expect(resolveRead).toBeTypeOf("function"));
    const second = store.dispatch(updateCartItemQuantityAsync({ cartProductSizeId: "10", quantity: 5 }));
    sessionStorage.setItem("token", "second"); resolveRead([]); await first; await second;
    expect(api.updateItemInCart).not.toHaveBeenCalled();
  });
});
