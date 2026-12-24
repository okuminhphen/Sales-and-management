import { AxiosError, type AxiosAdapter } from "axios";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

// Everything below is loaded by a page of another shop, in a browser that is also signed in to happyshop.
vi.hoisted(() => {
  window.history.replaceState({}, "", "/s/may-wear/products");
  sessionStorage.setItem("user", JSON.stringify({ userId: "7", token: "happyshop-token" }));
  sessionStorage.setItem("token", "happyshop-token");
  localStorage.setItem("guest_cart", JSON.stringify([{ id: "x", productId: "1", productVariantId: "1", quantity: 1 }]));
});
import sharedApi, { adminApi, customerApi } from "../../../src/middlewares/axiosConfig";
import { rememberProductAnchor } from "../../../src/components/ProductsPage/productDiscoveryNavigation";
import { mergeGuestCart } from "../../../src/services/guestCartMerge";
import store from "../../../src/store/store";
import { loadLocalStorageCart } from "../../../src/store/slices/cartSlice";
import { logout, setUser } from "../../../src/store/slices/userSlice";
import type { UserSession } from "../../../src/types/auth";
import { addToLocalStorageCart } from "../../../src/utils/localStorageCart";

const session = { userId: "21", customerId: "21", accountId: "9", email: "lan@example.test", token: "may-token",
  userRole: { name: "CUSTOMER" } } as UserSession;
const sent: { url: string; authorization: unknown }[] = [];
const answer = (status = 200): AxiosAdapter => async (config) => {
  sent.push({ url: `${config.baseURL}${config.url}`, authorization: config.headers.get("Authorization") });
  const response = { config, data: { EC: 0, DT: [], pagination: { page: 1, limit: 100, totalItems: 0, totalPages: 0 } }, status, statusText: "", headers: {} };
  if (status !== 200) throw new AxiosError("Refused", "ERR_BAD_REQUEST", config, undefined, response);
  return response;
};
const happyshop = () => ({ session: ["token", "user"].map((key) => sessionStorage.getItem(key)), cart: localStorage.getItem("guest_cart") });
let before: ReturnType<typeof happyshop>;

beforeEach(() => { before = happyshop(); sent.length = 0; for (const client of [sharedApi, customerApi, adminApi]) client.defaults.adapter = answer(); });
afterEach(() => { expect(happyshop()).toEqual(before); });

it("does not start with the session or cart of happyshop", async () => {
  expect(store.getState().user).toMatchObject({ currentUser: null, isAuthenticated: false });
  await store.dispatch(loadLocalStorageCart());
  expect(store.getState().cart.cartItems).toEqual([]);
  await customerApi.get("/profile");
  expect(sent).toEqual([{ url: "/api/v1/shops/may-wear/profile", authorization: undefined }]);
});

it("names the shop in every storefront call and in no back-office call", async () => {
  store.dispatch(setUser(session));
  await sharedApi.get("/product/read");
  await customerApi.get("/profile");
  await adminApi.get("/employee/read/1");
  expect(sent).toEqual([
    { url: "/api/v1/shops/may-wear/product/read", authorization: "Bearer may-token" },
    { url: "/api/v1/shops/may-wear/profile", authorization: "Bearer may-token" },
    { url: "/api/v1/employee/read/1", authorization: undefined },
  ]);
});

it("ends only the session of this shop", async () => {
  store.dispatch(setUser(session));
  expect(sessionStorage.getItem("shop:may-wear:token")).toBe("may-token");
  customerApi.defaults.adapter = answer(401);
  await expect(customerApi.get("/profile")).rejects.toThrow();
  const left = () => Object.keys(sessionStorage).filter((key) => key.startsWith("shop:"));
  expect(left()).toEqual([]);
  store.dispatch(setUser(session));
  store.dispatch(logout());
  expect(left()).toEqual([]);
});

it("merges only the guest cart of this shop after sign-in", async () => {
  addToLocalStorageCart({ productId: "5", productVariantId: "6", sizeId: "2", quantity: 3 });
  store.dispatch(setUser(session));
  await mergeGuestCart("21");
  expect(sent.filter(({ url }) => url.endsWith("/cart/add"))).toHaveLength(1);
  expect(JSON.parse(localStorage.getItem("shop:may-wear:guest_cart")!)).toEqual([]);
});

it("remembers the scroll position per shop", () => {
  rememberProductAnchor("entry", "", "5", document.createElement("a"));
  expect(sessionStorage.getItem("product-directory-anchors")).toBeNull();
  expect(sessionStorage.getItem("shop:may-wear:product-directory-anchors")).toContain('"5"');
});
