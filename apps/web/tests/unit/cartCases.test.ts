import { configureStore } from "@reduxjs/toolkit";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mergeGuestCart } from "../../src/services/guestCartMerge";
import cartReducer, { addToCartAsync, fetchCart, updateCartItemQuantityAsync } from "../../src/store/slices/cartSlice";
import { cartLineTotal, cartTotal } from "../../src/utils/cartMoney";
import { saveLocalStorageCart } from "../../src/utils/localStorageCart";

const api = vi.hoisted(() => ({ readCompleteCart: vi.fn(), setCartLine: vi.fn(), deleteItemInCart: vi.fn() }));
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
    await store.dispatch(addToCartAsync(input));
    await store.dispatch(addToCartAsync(input)).unwrap();
    expect(api.setCartLine).toHaveBeenCalledExactlyOnceWith({ variantId: "11", quantity: 2, from: 0 });
    expect(store.getState().cart.cartItems[0].quantity).toBe(2);
  });
  it("counts a new click after a full read has confirmed the previous addition", async () => {
    const store = makeStore();
    api.readCompleteCart.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce([line(2)]).mockResolvedValueOnce([line(2)]).mockResolvedValue([line(4)]);
    await store.dispatch(addToCartAsync(input));
    await store.dispatch(fetchCart()).unwrap();
    await store.dispatch(addToCartAsync(input)).unwrap();
    expect(api.setCartLine).toHaveBeenLastCalledWith({ variantId: "11", quantity: 4, from: 2 });
    expect(store.getState().cart.totalQuantity).toBe(4);
  });
  it("sends the same command again after a lost answer, even after the page is reloaded", async () => {
    const store = makeStore();
    api.readCompleteCart.mockResolvedValue([]);
    api.setCartLine.mockRejectedValueOnce(new Error("lost acknowledgement"));
    await store.dispatch(addToCartAsync(input));
    expect(store.getState().cart.error).toMatch(/không cộng hai lần/i);
    vi.resetModules();
    const reloaded = await import("../../src/store/slices/cartSlice");
    await store.dispatch(reloaded.addToCartAsync(input));
    expect(api.setCartLine.mock.calls).toEqual([1, 2].map(() => [{ variantId: "11", quantity: 2, from: 0 }]));
    expect(store.getState().cart.error).toBeNull();
  });
  it("shows the newest cart when another tab changed the line first", async () => {
    const store = makeStore();
    api.readCompleteCart.mockResolvedValueOnce([line(1)]).mockResolvedValue([line(4)]);
    await store.dispatch(fetchCart());
    api.setCartLine.mockRejectedValue({ response: { status: 409 } });
    await store.dispatch(updateCartItemQuantityAsync({ cartItemId: "10", quantity: 2 }));
    expect(api.setCartLine).toHaveBeenCalledExactlyOnceWith({ variantId: "11", quantity: 2, from: 1 });
    expect(store.getState().cart.cartItems[0].quantity).toBe(4);
    expect(store.getState().cart.error).toMatch(/đã được đổi ở nơi khác/);
  });
  it.each([[404, /ngừng bán/], [503, /chưa cập nhật được/i]])("says why a line could not be changed (%i)", async (status, message) => {
    const store = makeStore();
    api.readCompleteCart.mockResolvedValue([line(1)]);
    await store.dispatch(fetchCart());
    api.setCartLine.mockRejectedValue({ response: { status } });
    await store.dispatch(updateCartItemQuantityAsync({ cartItemId: "10", quantity: 2 }));
    expect(store.getState().cart.error).toMatch(message);
  });
  it("serializes cart writes and reads so a late read cannot restore the old quantity", async () => {
    const store = makeStore(); let resolveRead!: (rows: ReturnType<typeof line>[]) => void;
    api.readCompleteCart.mockResolvedValueOnce([line(1)]);
    await store.dispatch(fetchCart());
    api.readCompleteCart.mockImplementationOnce(() => new Promise(resolve => { resolveRead = resolve; })).mockResolvedValue([line(5)]);
    const read = store.dispatch(fetchCart());
    await vi.waitFor(() => expect(resolveRead).toBeTypeOf("function"));
    const write = store.dispatch(updateCartItemQuantityAsync({ cartItemId: "10", quantity: 5 }));
    expect(api.setCartLine).not.toHaveBeenCalled();
    resolveRead([line(1)]); await read; await write;
    expect(store.getState().cart.cartItems[0].quantity).toBe(5);
  });
  it("does not send a queued command after its session changes", async () => {
    const store = makeStore(); let resolveRead!: (rows: ReturnType<typeof line>[]) => void;
    sessionStorage.setItem("token", "first");
    api.readCompleteCart.mockResolvedValueOnce([line(1)]);
    await store.dispatch(fetchCart());
    api.readCompleteCart.mockImplementationOnce(() => new Promise(resolve => { resolveRead = resolve; }));
    const first = store.dispatch(fetchCart());
    await vi.waitFor(() => expect(resolveRead).toBeTypeOf("function"));
    const second = store.dispatch(updateCartItemQuantityAsync({ cartItemId: "10", quantity: 5 }));
    sessionStorage.setItem("token", "second"); resolveRead([]); await first; await second;
    expect(api.setCartLine).not.toHaveBeenCalled();
  });
  it("does not swallow a session change when refreshing the cart after an add fails", async () => {
    const store = makeStore();
    sessionStorage.setItem("token", "first");
    api.readCompleteCart.mockResolvedValueOnce([]).mockImplementationOnce(async () => {
      sessionStorage.setItem("token", "second");
      throw new Error("refresh offline");
    });
    await store.dispatch(addToCartAsync(input));
    expect(store.getState().cart.error).toMatch(/Phiên đăng nhập đã thay đổi/);
  });
  it("queues guest cart merge ahead of concurrent cart reads", async () => {
    const store = makeStore();
    let finishMerge!: () => void;
    saveLocalStorageCart([{ id: "guest-1", productId: "1", productVariantId: "11", quantity: 2 }]);
    api.readCompleteCart.mockResolvedValueOnce([]).mockResolvedValue([line(2)]);
    api.setCartLine.mockImplementationOnce(() => new Promise<void>((resolve) => { finishMerge = resolve; }));
    const merging = mergeGuestCart("21");
    await vi.waitFor(() => expect(finishMerge).toBeTypeOf("function"));
    const reading = store.dispatch(fetchCart());
    expect(api.readCompleteCart).toHaveBeenCalledTimes(1);
    finishMerge();
    await merging;
    await reading;
    expect(api.readCompleteCart).toHaveBeenCalledTimes(2);
    expect(store.getState().cart.totalQuantity).toBe(2);
  });
});
