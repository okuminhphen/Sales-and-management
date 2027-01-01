import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getLocalStorageCart, saveLocalStorageCart, type CartItem } from "../../src/utils/localStorageCart";

const cartApi = vi.hoisted(() => ({ getCart: vi.fn(), setCartLine: vi.fn() }));
vi.mock("../../src/services/cartService", () => cartApi);

// Discover the new service without a static missing-module collection failure in RED.
const mergeModules = import.meta.glob("../../src/services/guestCartMerge.ts");
async function merge(customerId: string) {
  const loader = mergeModules["../../src/services/guestCartMerge.ts"];
  expect(loader, "guest cart session merge service must be implemented").toBeTypeOf("function");
  const service = await loader() as { mergeGuestCart: (id: string) => Promise<void> };
  return service.mergeGuestCart(customerId);
}

const guest: CartItem = {
  id: "guest-11", productId: "11", productVariantId: "111", quantity: 2,
};
const row = (id: string, productId: string, productVariantId: string, quantity: number) => ({
  id, productId, productVariantId, quantity, name: `Product ${productId}`,
  price: "129000.0000", images: [], choices: [{ code: "size", label: "Cỡ", value: "M" }], catalogActive: true,
});
type ServerLine = ReturnType<typeof row>;
const cartResponse = (items: ServerLine[]) => ({
  data: {
    EC: 0, EM: "OK", DT: items.map((item) => ({ ...item })),
    pagination: { page: 1, limit: 100, totalItems: items.length, totalPages: items.length ? 1 : 0 },
  },
});

describe("guest cart session merge avoids duplicate increments", () => {
  let server: ServerLine[];
  /** Compares and sets the way the server does. */
  const set = async ({ variantId, quantity, from }: { variantId: string; quantity: number; from: number }) => {
    const line = server.find((item) => item.productVariantId === variantId);
    if ((line?.quantity ?? 0) === quantity) return;
    if ((line?.quantity ?? 0) !== from) throw { response: { status: 409 } };
    if (line) line.quantity = quantity;
    else server.push(row(`5${variantId}`, variantId.slice(0, 2), variantId, quantity));
  };
  const quantities = () => server.map((line) => [line.productVariantId, line.quantity]);
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.resetAllMocks();
    server = [];
    cartApi.getCart.mockImplementation(async () => cartResponse(server));
    cartApi.setCartLine.mockImplementation(set);
    saveLocalStorageCart([guest]);
  });
  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it("finishes merging when the same session renews between cart calls", async () => {
    const token = (time: number) => "a." + btoa(JSON.stringify({ sid: "0d31b1c7-1642-4539-84d5-bc34b3bef790", iat: time })) + ".b";
    sessionStorage.setItem("token", token(100));
    cartApi.getCart.mockImplementationOnce(async () => {
      sessionStorage.setItem("token", token(701));
      return cartResponse(server);
    });
    await merge("21");
    expect(getLocalStorageCart()).toEqual([]);
    expect(quantities()).toEqual([["111", 2]]);
  });

  it.each([true, false])("finishes after a lost answer without adding twice (command arrived: %s)", async (arrived) => {
    server = [row("511", "11", "111", 3), row("512", "12", "112", 7)];
    let durable = false;
    cartApi.setCartLine.mockImplementationOnce(async (input) => {
      durable = localStorage.getItem("guest-merge:21:guest-11") !== null && sessionStorage.length === 0;
      if (arrived) await set(input);
      throw new Error("The answer was lost");
    });
    await expect(merge("21")).rejects.toThrow();
    expect(durable).toBe(true);
    expect(getLocalStorageCart()).toEqual([guest]);

    vi.resetModules();
    await merge("21");
    expect(quantities()).toEqual([["111", 5], ["112", 7]]);
    expect(getLocalStorageCart()).toEqual([]);
    expect(localStorage.getItem("guest-merge:21:guest-11")).toBeNull();
    expect(sessionStorage).toHaveLength(0);
  });

  it.each([408, 500, 502, 503, 504])("keeps the guest cart after a %s and finishes on the next try", async (status) => {
    cartApi.setCartLine.mockRejectedValueOnce({ response: { status } });
    await expect(merge("21")).rejects.toBeDefined();
    expect(getLocalStorageCart()).toEqual([guest]);
    await merge("21");
    expect(quantities()).toEqual([["111", 2]]);
  });

  it("adds to what another tab wrote in the meantime", async () => {
    cartApi.setCartLine.mockImplementationOnce(async (input) => {
      server = [row("511", "11", "111", 4)];
      return set(input);
    });
    await merge("21");
    expect(quantities()).toEqual([["111", 6]]);
    expect(getLocalStorageCart()).toEqual([]);
  });

  it("gives up when the cart keeps changing, and keeps the guest cart", async () => {
    cartApi.setCartLine.mockRejectedValue({ response: { status: 409 } });
    await expect(merge("21")).rejects.toBeDefined();
    expect(cartApi.setCartLine).toHaveBeenCalledTimes(3);
    expect(getLocalStorageCart()).toEqual([guest]);
    expect(localStorage.getItem("guest-merge:21:guest-11")).toBeNull();
    expect(sessionStorage).toHaveLength(0);
  });

  it("stops a merge before writing when the customer token changed during its cart read", async () => {
    sessionStorage.setItem("token", "customer-21");
    cartApi.getCart.mockImplementation(async () => {
      sessionStorage.setItem("token", "customer-22");
      return cartResponse([]);
    });
    await expect(merge("21")).rejects.toThrow();
    expect(cartApi.setCartLine).not.toHaveBeenCalled();
    expect(getLocalStorageCart()).toEqual([guest]);
  });

  it("does not reuse progress for an acknowledged line added again after another line fails", async () => {
    const other = { ...guest, id: "guest-12", productId: "12", productVariantId: "112" };
    saveLocalStorageCart([guest, other]);
    cartApi.setCartLine.mockImplementation(async (input) => {
      if (input.variantId === "112") throw new Error("Other product unavailable");
      return set(input);
    });
    await merge("21").catch(() => undefined);
    expect(getLocalStorageCart()).toEqual([other]);
    saveLocalStorageCart([guest, other]);
    await merge("21").catch(() => undefined);
    expect(quantities()).toEqual([["111", 4]]);
    expect(getLocalStorageCart()).toEqual([other]);
  });

  it("does not double-add when another tab finishes first, and does not skip a later merge in tab 1", async () => {
    cartApi.setCartLine.mockImplementationOnce(async (input) => {
      await set(input);
      throw new Error("The answer was lost");
    });
    await expect(merge("21")).rejects.toThrow();
    expect(quantities()).toEqual([["111", 2]]);
    expect(getLocalStorageCart()).toEqual([guest]);
    expect(sessionStorage.getItem("guest-merge:21:guest-11")).toBeNull();
    expect(localStorage.getItem("guest-merge:21:guest-11")).toBe("2");

    // Tab 2 finishes the merge and clears the shared localStorage key.
    await merge("21");
    expect(quantities()).toEqual([["111", 2]]);
    expect(getLocalStorageCart()).toEqual([]);
    expect(localStorage.getItem("guest-merge:21:guest-11")).toBeNull();

    // Later, Tab 1 adds the item again and merges: with no stale sessionStorage key, it must merge cleanly.
    saveLocalStorageCart([guest]);
    await merge("21");
    expect(quantities()).toEqual([["111", 4]]);
    expect(getLocalStorageCart()).toEqual([]);
    expect(localStorage.getItem("guest-merge:21:guest-11")).toBeNull();
  });
});
