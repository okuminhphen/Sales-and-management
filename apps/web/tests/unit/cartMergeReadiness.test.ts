import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getLocalStorageCart,
  mergeLocalStorageCartWithServer,
  saveLocalStorageCart,
  type CartItem,
} from "../../src/utils/localStorageCart";

const first: CartItem = {
  id: "guest-first", productId: "11", productVariantId: "111", sizeId: "1", quantity: 2,
};
const second: CartItem = {
  id: "guest-second", productId: "12", productVariantId: "112", sizeId: "2", quantity: 1,
};
const acknowledged = () => ({ data: { EC: 0, EM: "OK" } });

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
      .mockImplementationOnce(async () => acknowledged())
      .mockImplementationOnce(async () => {
        persistedWhenSecondStarted = getLocalStorageCart();
        throw unavailable;
      });

    const outcome = await mergeLocalStorageCartWithServer([first, second], add)
      .then(() => null, (error: unknown) => error);

    expect(persistedWhenSecondStarted).toEqual([second]);
    expect(getLocalStorageCart()).toEqual([second]);
    expect(outcome).toBe(unavailable);

    add.mockClear().mockResolvedValueOnce(acknowledged());
    await mergeLocalStorageCartWithServer(getLocalStorageCart(), add);

    expect(add.mock.calls).toEqual([[{ id: "12", sizeId: "2", quantity: 1 }]]);
    expect(getLocalStorageCart()).toEqual([]);
  });

  it("keeps an item and rejects when a resolved API response reports failure", async () => {
    saveLocalStorageCart([first]);
    const add = vi.fn().mockResolvedValue({ data: { EC: 1, EM: "Variant unavailable" } });

    let rejected = false;
    await mergeLocalStorageCartWithServer([first], add).catch(() => { rejected = true; });

    expect(rejected).toBe(true);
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

  it.each([undefined, "not-an-id"])(
    "preserves a guest item with invalid size ID %s instead of dropping it",
    async (sizeId) => {
      const invalid: CartItem = { ...first, sizeId };
      saveLocalStorageCart([invalid]);
      const add = vi.fn().mockResolvedValue(acknowledged());

      await mergeLocalStorageCartWithServer([invalid], add).catch(() => undefined);

      expect(getLocalStorageCart()).toEqual([invalid]);
      expect(add).not.toHaveBeenCalled();
    },
  );
});
