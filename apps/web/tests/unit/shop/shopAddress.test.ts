import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const open = async (address: string) => {
  window.history.replaceState({ entry: 1 }, "", address);
  vi.resetModules();
  return import("../../../src/config/shop");
};
const address = () => window.location.pathname + window.location.search + window.location.hash;

describe("the shop of a page address", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => window.history.replaceState({}, "", "/"));

  it.each(["/", "/products?page=2", "/product/9", "/s", "/s/", "/shops/may-wear", "/admin", "/studio/7"])(
    "keeps %s an address of happyshop", async (path) => {
      const shop = await open(path);
      expect(shop).toMatchObject({ shopSlug: null, shopBase: "", shopApiPath: "" });
      expect(shop.shopKey("token")).toBe("token");
      expect(shop.shopPath("/product/9")).toBe("/product/9");
      expect(address()).toBe(path);
    });

  it.each(["/s/may-wear", "/s/may-wear/", "/s/may-wear/product/9?x=1"])("reads the shop from %s", async (path) => {
    const shop = await open(path);
    expect(shop).toMatchObject({ shopSlug: "may-wear", shopBase: "/s/may-wear", shopApiPath: "/shops/may-wear" });
    expect(shop.shopKey("token")).toBe("shop:may-wear:token");
    expect(shop.shopPath("/product/9")).toBe("/s/may-wear/product/9");
    expect(address()).toBe(path);
  });

  it.each([
    ["/s/happyshop", "/"],
    ["/s/happyshop/product/9?x=1#reviews", "/product/9?x=1#reviews"],
    ["/s/happyshop//other.example/x", "/other.example/x"],
  ])("gives happyshop one address: %s", async (path, expected) => {
    const shop = await open(path);
    expect(shop.shopSlug).toBeNull();
    expect(address()).toBe(expected);
    expect(window.history.state).toEqual({ entry: 1 });
  });

  it("knows a name that no shop can have", async () => {
    for (const path of ["/s/May", "/s/a--b", "/s/a%2Fb", "/s/-a", `/s/${"a".repeat(49)}`]) {
      expect((await open(path)).shopSlugIsValid).toBe(false);
    }
    for (const path of ["/", "/s/may-wear", "/s/7"]) expect((await open(path)).shopSlugIsValid).toBe(true);
  });
});
