import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getLocalStorageCart, saveLocalStorageCart, type CartItem } from "../../src/utils/localStorageCart";

const cartApi = vi.hoisted(() => ({ getCart: vi.fn(), addItemToCart: vi.fn(), updateItemInCart: vi.fn() }));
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
const acknowledged = () => ({ data: { EC: 0, EM: "OK" } });

describe("guest cart session merge avoids duplicate increments", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.resetAllMocks();
    saveLocalStorageCart([guest]);
  });
  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it("reconciles a lost POST acknowledgement after refresh without adding the quantity twice", async () => {
    let server: ServerLine[] = [];
    let markerWasDurableBeforePost = false;
    cartApi.getCart.mockImplementation(async () => cartResponse(server));
    const timeout = new Error("POST acknowledgement was lost");
    cartApi.addItemToCart.mockImplementation(async () => {
      markerWasDurableBeforePost = sessionStorage.length > 0;
      throw timeout;
    });

    await merge("21").catch(() => undefined);

    expect(markerWasDurableBeforePost).toBe(true);
    expect(getLocalStorageCart()).toEqual([guest]);
    // The write committed, but was only visible to the next page visit.
    server = [row("511", "11", "111", 2)];
    vi.resetModules();
    await merge("21");

    expect(cartApi.addItemToCart).toHaveBeenCalledTimes(1);
    expect(cartApi.updateItemInCart).not.toHaveBeenCalled();
    expect(server[0].quantity).toBe(2);
    expect(getLocalStorageCart()).toEqual([]);
  });

  it("keeps an uncertain POST pending when refresh still cannot find its line", async () => {
    cartApi.getCart.mockResolvedValue(cartResponse([]));
    cartApi.addItemToCart.mockRejectedValue(new Error("Unknown POST result"));
    await merge("21").catch(() => undefined);
    expect(getLocalStorageCart()).toEqual([guest]);

    vi.resetModules();
    let rejected = false;
    await merge("21").catch(() => { rejected = true; });

    expect(rejected).toBe(true);
    expect(cartApi.addItemToCart).toHaveBeenCalledTimes(1);
    expect(cartApi.updateItemInCart).not.toHaveBeenCalled();
    expect(getLocalStorageCart()).toEqual([guest]);
  });

  it("retries a definitively rejected add after the variant becomes available", async () => {
    cartApi.getCart.mockResolvedValue(cartResponse([]));
    cartApi.addItemToCart.mockRejectedValueOnce({ response: { status: 409, data: { EC: 1 } } })
      .mockResolvedValue(acknowledged());
    await expect(merge("21")).rejects.toBeDefined();
    expect(getLocalStorageCart()).toEqual([guest]);
    await merge("21");
    expect(cartApi.addItemToCart).toHaveBeenCalledTimes(2);
    expect(getLocalStorageCart()).toEqual([]);
  });

  it.each([408, 500, 502, 503, 504])("keeps a %s outcome uncertain instead of risking another increment", async status => {
    cartApi.getCart.mockResolvedValue(cartResponse([]));
    cartApi.addItemToCart.mockRejectedValue({ response: { status, data: { EC: -1 } } });
    await expect(merge("21")).rejects.toBeDefined();
    await expect(merge("21")).rejects.toThrow("chưa rõ kết quả");
    expect(cartApi.addItemToCart).toHaveBeenCalledTimes(1);
    expect(getLocalStorageCart()).toEqual([guest]);
  });

  it("recalculates an absolute merge target after a definite update rejection", async () => {
    let server = [row("511", "11", "111", 3)];
    cartApi.getCart.mockImplementation(async () => cartResponse(server));
    cartApi.updateItemInCart.mockRejectedValueOnce({ response: { status: 409, data: { EC: 1 } } })
      .mockResolvedValue(acknowledged());
    await expect(merge("21")).rejects.toBeDefined();
    server = [row("511", "11", "111", 4)];
    await merge("21");
    expect(cartApi.updateItemInCart).toHaveBeenLastCalledWith({ cartProductSizeId: "511", quantity: 6 });
    expect(getLocalStorageCart()).toEqual([]);
  });

  it("sets an existing line to the recorded absolute target and preserves unrelated server lines", async () => {
    const server = [row("511", "11", "111", 3), row("512", "12", "112", 7)];
    const unrelated = { ...server[1] };
    cartApi.getCart.mockImplementation(async () => cartResponse(server));
    cartApi.updateItemInCart.mockImplementation(async (input: { cartProductSizeId: string; quantity: number }) => {
      const line = server.find((item) => item.id === input.cartProductSizeId);
      if (!line) throw new Error("Unknown server cart line");
      line.quantity = input.quantity;
      return acknowledged();
    });

    await merge("21");

    expect(cartApi.addItemToCart).not.toHaveBeenCalled();
    expect(cartApi.updateItemInCart).toHaveBeenCalledWith({ cartProductSizeId: "511", quantity: 5 });
    expect(server[0].quantity).toBe(5);
    expect(server[1]).toEqual(unrelated);
    expect(getLocalStorageCart()).toEqual([]);
  });
  it("stops a merge before writing when the customer token changed during its cart read", async () => {
    sessionStorage.setItem("token", "customer-21");
    cartApi.getCart.mockImplementation(async () => {
      sessionStorage.setItem("token", "customer-22");
      return cartResponse([]);
    });
    await expect(merge("21")).rejects.toThrow();
    expect(cartApi.addItemToCart).not.toHaveBeenCalled();
    expect(getLocalStorageCart()).toEqual([guest]);
  });
  it("does not reuse progress for an acknowledged line added again after another line fails", async () => {
    const other = { ...guest, id: "guest-12", productId: "12", productVariantId: "112" };
    saveLocalStorageCart([guest, other]);
    const server: ServerLine[] = [];
    cartApi.getCart.mockImplementation(async () => cartResponse(server));
    cartApi.addItemToCart.mockImplementation(async (input: { productVariantId: string; quantity: number }) => {
      if (input.productVariantId === "112") throw new Error("Other product unavailable");
      server.push(row("511", "11", "111", input.quantity)); return acknowledged();
    });
    await merge("21").catch(() => undefined);
    expect(getLocalStorageCart()).toEqual([other]);
    saveLocalStorageCart([guest, other]);
    cartApi.updateItemInCart.mockImplementation(async (input: { quantity: number }) => {
      server[0].quantity = input.quantity; return acknowledged();
    });
    await merge("21").catch(() => undefined);
    expect(server[0].quantity).toBe(4);
    expect(getLocalStorageCart()).toEqual([other]);
  });
});
