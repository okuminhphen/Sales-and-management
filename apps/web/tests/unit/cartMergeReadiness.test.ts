import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getLocalStorageCart,
  mergeLocalStorageCartWithServer,
  saveLocalStorageCart,
  type CartItem,
} from "../../src/utils/localStorageCart";

const first: CartItem = {
  id: "guest-first", productId: "11", productVariantId: "111", quantity: 2,
};
const second: CartItem = {
  id: "guest-second", productId: "12", productVariantId: "112", quantity: 1,
};

describe("guest cart merge recovery", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("removes acknowledged items immediately, keeps failed items, and retries only the remainder", async () => {
    saveLocalStorageCart([first, second]);
    const unavailable = new Error("Cart API unavailable");
    let persistedWhenSecondStarted: CartItem[] | undefined;
    const add = vi.fn()
      .mockResolvedValueOnce(undefined)
      .mockImplementationOnce(async () => {
        persistedWhenSecondStarted = getLocalStorageCart();
        throw unavailable;
      });

    const outcome = await mergeLocalStorageCartWithServer([first, second], add)
      .then(() => null, (error: unknown) => error);

    expect(persistedWhenSecondStarted).toEqual([second]);
    expect(getLocalStorageCart()).toEqual([second]);
    expect(outcome).toBe(unavailable);

    add.mockClear().mockResolvedValueOnce(undefined);
    await mergeLocalStorageCartWithServer(getLocalStorageCart(), add);

    expect(add.mock.calls).toEqual([[second]]);
    expect(getLocalStorageCart()).toEqual([]);
  });

  it("keeps a product that is off sale and still merges the ones after it", async () => {
    saveLocalStorageCart([first, second]);
    const offSale = { response: { status: 404 } };
    const add = vi.fn().mockRejectedValueOnce(offSale).mockResolvedValueOnce(undefined);

    await expect(mergeLocalStorageCartWithServer([first, second], add)).rejects.toBe(offSale);

    expect(add).toHaveBeenCalledTimes(2);
    expect(getLocalStorageCart()).toEqual([first]);
  });

  it("keeps an unacknowledged item after a timeout and exposes the error", async () => {
    saveLocalStorageCart([first]);
    const timeout = new Error("Request timed out before acknowledgement");
    const add = vi.fn().mockRejectedValue(timeout);

    const outcome = await mergeLocalStorageCartWithServer([first], add)
      .then(() => null, (error: unknown) => error);

    expect(outcome).toBe(timeout);
    expect(getLocalStorageCart()).toEqual([first]);
  });
});
