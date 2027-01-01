import { act, cleanup, configure, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AxiosError, type AxiosAdapter } from "axios";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => window.history.replaceState({}, "", "/stores/42/preview"));
vi.mock("socket.io-client", () => ({ io: vi.fn() }));
import App from "../../../src/App";
import { shopApiPath, shopBase, shopKey } from "../../../src/config/shop";
import sharedApi, { adminApi, customerApi } from "../../../src/middlewares/axiosConfig";
import store from "../../../src/store/store";
import { draftOf, pageWith } from "../studioDraft";

configure({ asyncUtilTimeout: 10_000 });
const price = "100000.0000";
const chair = { id: "5", name: "Ghế mây", slug: "ghe-may", productKind: null, categoryId: "1", image: null, minPrice: price, maxPrice: price, inStock: true, specs: [] };
const chairPage = { ...chair, description: null, category: { id: "1", name: "Ghế", slug: "ghe" }, kind: null, images: [], sizeGuide: null, options: [], variants: [{ id: "6", choices: {}, price, inStock: true }] };
const calls: { url: string; token: unknown }[] = [];
let refused = false;
let missingStatus: number | null = null;
let empty = false;
const groups = [{ id: "31", name: "Sofa", parentId: null }, { id: "32", name: "Bàn ghế", parentId: null }];
const adapter: AxiosAdapter = async (config) => {
  const url = `${config.baseURL}${config.url}`;
  calls.push({ url, token: config.headers.get("Authorization") });
  const reply = (data: unknown, status = 200) => ({ config, data, status, statusText: "", headers: {} });
  if (refused) throw new AxiosError("Refused", "ERR_BAD_REQUEST", config, undefined, reply({ error: { code: "UNAUTHENTICATED" } }, 401));
  if (missingStatus !== null && (url.includes("/storefront") || url.endsWith("/products"))) {
    throw new AxiosError("Missing", "ERR_BAD_REQUEST", config, undefined, reply({ error: { code: missingStatus === 404 ? "STORE_NOT_FOUND" : "FORBIDDEN" } }, missingStatus));
  }
  if (url === "/api/v1/stores/42/storefront") return reply({ data: draftOf() });
  if (url === "/api/v1/stores/42/storefront/revisions/7/preview") return reply({ data: { revisionId: "7", name: "Nếp", slug: "nep", industryCode: "furniture", page: pageWith([{ type: "hero", style: "plain", title: "Bản cũ" }]) } });
  if (url.endsWith("/products/5")) return reply({ data: chairPage });
  if (empty && url.endsWith("/category/read")) return reply({ EC: 0, DT: groups, pagination: { page: 1, limit: 100, totalItems: 2, totalPages: 1 } });
  if (empty && url.endsWith("/products")) return reply({ data: { page: 1, limit: 1, totalItems: 0, items: [] } });
  if (url.endsWith("/products")) return reply({ data: { page: 1, limit: 12, totalItems: 1, items: [chair] } });
  if (url.endsWith("/catalog/filters")) return reply({ data: { categories: [{ id: "1", count: 1 }], minPrice: price, maxPrice: price, filters: [] } });
  return reply({ EC: 0, DT: [], pagination: { page: 1, limit: 100, totalItems: 0, totalPages: 0 } });
};
const visit = (path = "") => {
  window.history.replaceState({}, "", `/stores/42/preview${path}`);
  return render(<Provider store={store}><App /></Provider>);
};
const heading = (name: string) => screen.findByRole("heading", { level: 1, name });

describe("the preview of a shop", () => {
  beforeEach(() => {
    vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    calls.length = 0; refused = false; missingStatus = null; empty = false; sessionStorage.setItem("token", "mine");
    for (const client of [sharedApi, customerApi, adminApi]) client.defaults.adapter = adapter;
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); sessionStorage.clear(); });

  it("shows the draft with the session of the studio, and nothing that buys or signs in", async () => {
    expect([shopBase, shopApiPath, shopKey("token")]).toEqual(["/stores/42/preview", "/stores/42", "preview:42:token"]);
    visit();
    await heading("Góc của bạn");
    expect(screen.getByText(/Xem thử · Khách chưa thấy trang này/)).toBeVisible();
    expect(await screen.findByRole("link", { name: /Ghế mây/ })).toHaveAttribute("href", "/stores/42/preview/product/5");
    expect(calls.every(({ url, token }) => url.startsWith("/api/v1/stores/42") && token === "Bearer mine")).toBe(true);
    for (const name of ["Tài khoản", /Mở chat|Trợ lý/]) expect(screen.queryByRole("button", { name })).toBeNull();
    expect(screen.queryByRole("link", { name: /Giỏ hàng/ })).toBeNull();
    expect(document.title).toBe("Nếp · Xem thử");
    fireEvent.click(screen.getByRole("link", { name: /Ghế mây/ }));
    await heading("Ghế mây");
    expect(screen.getByText("Đây là trang xem thử nên chưa thể đặt hàng.")).toBeVisible();
    expect(screen.queryByRole("button", { name: /Thêm vào giỏ/ })).toBeNull();
  });

  it.each(["/cart", "/login", "/admin", "/studio"])("has no %s", async (path) => {
    visit(path);
    await heading("Góc của bạn");
    expect(window.location.pathname).toBe("/stores/42/preview");
  });

  it("shows labelled examples on every page of a shop without goods, and writes nothing", async () => {
    empty = true;
    visit();
    await heading("Góc của bạn");
    expect(screen.getByText(/Hàng minh họa, không phải hàng của bạn/)).toBeVisible();
    fireEvent.click(await screen.findByRole("link", { name: /Sofa hai chỗ/ }));
    await heading("Sofa hai chỗ");
    expect(screen.getByText("160 × 82 × 75 cm (rộng × sâu × cao)")).toBeVisible();
    fireEvent.click(screen.getByRole("radio", { name: "Kem" }));
    expect(await screen.findByText(/Tối đa 5 sản phẩm/)).toBeVisible();
    expect(screen.getByText("Đây là trang xem thử nên chưa thể đặt hàng.")).toBeVisible();
    // One question told that the shop is empty. After that nothing asks the server about goods.
    expect(calls.filter(({ url }) => /products|catalog|recommend|availability/.test(url)).map(({ url }) => url)).toEqual(["/api/v1/stores/42/products"]);
  });

  it("filters the examples as it filters real goods", async () => {
    empty = true;
    visit("/products?widthCm=100");
    expect(await screen.findByRole("link", { name: /Bàn trà tròn/ })).toBeVisible();
    expect(screen.queryByRole("link", { name: /Sofa/ })).toBeNull();
  });

  it("shows one saved page", async () => {
    visit("?revision=7");
    await heading("Bản cũ");
  });

  it("never ends the session it borrows", async () => {
    const ended = vi.fn();
    window.addEventListener("sales:session-expired", ended);
    refused = true;
    visit();
    expect(await screen.findByRole("alert", { name: "Chưa mở được cửa hàng" })).toBeVisible();
    window.removeEventListener("sales:session-expired", ended);
    expect([sessionStorage.getItem("token"), ended.mock.calls]).toEqual(["mine", []]);
  });

  it("follows the studio around it and nobody else", async () => {
    const studio = document.createElement("iframe");
    document.body.append(studio);
    const parent = studio.contentWindow!;
    const post = vi.spyOn(parent, "postMessage").mockImplementation(() => undefined);
    vi.spyOn(window, "parent", "get").mockReturnValue(parent);
    visit();
    await heading("Góc của bạn");
    await waitFor(() => expect(post).toHaveBeenCalledWith({ type: "preview:ready" }, window.location.origin));
    const page = pageWith([{ type: "hero", style: "plain", title: "Đang gõ" }], { palette: "rose" });
    const send = (init: MessageEventInit) => act(() => { window.dispatchEvent(new MessageEvent("message", { data: { type: "preview:page", page }, ...init })); });
    send({ origin: "https://evil.test", source: parent }); send({ origin: window.location.origin, source: window });
    send({ origin: window.location.origin, source: parent, data: { type: "preview:page", page: { schemaVersion: 1 } } });
    expect(screen.queryByRole("heading", { name: "Đang gõ" })).toBeNull();
    send({ origin: window.location.origin, source: parent });
    await heading("Đang gõ");
    await waitFor(() => expect(document.documentElement.dataset.palette).toBe("rose"));
    studio.remove();
  });

  it.each([404, 403])("shows a missing-shop screen when preview returns %i even if products also fails", async (status) => {
    missingStatus = status;
    visit();
    expect(await screen.findByRole("alert", { name: "Không tìm thấy cửa hàng" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Thử lại" })).toBeNull();
  });

  it("shows a missing-shop screen when a preview revision returns 404", async () => {
    missingStatus = 404;
    visit("?revision=999");
    expect(await screen.findByRole("alert", { name: "Không tìm thấy cửa hàng" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Thử lại" })).toBeNull();
  });
});
