import { act, cleanup, configure, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AxiosError, type AxiosAdapter } from "axios";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const socket = vi.hoisted(() => {
  window.history.replaceState({}, "", "/s/may-wear");
  return { io: vi.fn(() => ({ active: true, connect: vi.fn(), disconnect: vi.fn(), emit: vi.fn(), on: vi.fn(), off: vi.fn() })) };
});
vi.mock("socket.io-client", () => ({ io: socket.io }));
vi.mock("../../../src/services/storeStudio", async (original) => ({ ...await original<object>(), storeStudioEnabled: true }));
import * as banners from "../../../src/services/shopBanner";
import { shopProducts } from "../../../src/services/shopProductService";
import App from "../../../src/App";
import sharedApi, { adminApi, customerApi } from "../../../src/middlewares/axiosConfig";
import store from "../../../src/store/store";
import { logout, setUser } from "../../../src/store/slices/userSlice";
import type { UserSession } from "../../../src/types/auth";

// The pages load on demand, and the first load of each one is slow while other test files run beside this one.
configure({ asyncUtilTimeout: 10_000 });

const price = "100000.0000";
const chair = { id: "5", name: "Ghế mây", slug: "ghe-may", productKind: null, categoryId: "1", image: null, minPrice: price, maxPrice: price, inStock: true,
  specs: [{ code: "widthCm", label: "Rộng", value: "60 cm" }] };
const chairPage = { ...chair, description: null, category: { id: "1", name: "Ghế", slug: "ghe" }, kind: null, images: [], specs: [], sizeGuide: null, options: [],
  variants: [{ id: "6", choices: {}, price, inStock: true }] };
const pageOf = (change: object = {}) => ({ schemaVersion: 2, palette: "green", fontPair: "book", home: [{ type: "products", title: "Hàng mới", source: "newest", limit: 8 }],
  listing: { layout: "square", facets: [] }, detail: { layout: "galleryFirst" }, ...change });
const may = (change?: object) => ({ storeId: "7", slug: "may-wear", name: "Mây", page: pageOf(change) });
let filters: object[] = [];
const customer = { userId: "21", accountId: "9", email: "lan@example.test", username: "lan", fullname: "Lan", phone: null };
const page = { pagination: { page: 1, limit: 100, totalItems: 1, totalPages: 1 } };
const urls: string[] = [];
let shop: () => unknown;
const refuse = (status: number, code: string) => () => { throw Object.assign(new Error(code), { status, code }); };

const adapter: AxiosAdapter = async (config) => {
  const url = `${config.baseURL}${config.url}`; urls.push(url);
  const reply = (data: unknown, status = 200) => ({ config, data, status, statusText: "", headers: {} });
  if (url === "/api/v1/shops/may-wear") {
    try { return reply({ data: await shop() }); }
    catch (error) {
      const { status, code } = error as { status: number; code: string };
      throw new AxiosError(code, "ERR_BAD_REQUEST", config, undefined, reply({ error: { code } }, status));
    }
  }
  if (url.endsWith("/products/5")) return reply({ data: chairPage });
  if (/\/user\/21$/.test(url)) return reply({ EC: 0, DT: customer });
  if (url.endsWith("/products")) return reply({ data: { page: 1, limit: 12, totalItems: 1, items: [chair] } });
  if (url.endsWith("/catalog/filters")) return reply({ data: { categories: [{ id: "1", count: 1 }], minPrice: price, maxPrice: price, filters } });
  if (url.endsWith("/bot/chat")) return reply({ reply: "Mời bạn xem", products: [{ id: "5", name: "Ghế mây", price, images: [] }] });
  if (/\/review\/product\/5$/.test(url)) {
    return reply({ EC: 0, DT: [{ id: "1", rating: 5, reviewText: "Đẹp", createdAt: "2026-12-24T00:00:00.000Z", user: null }], ...page });
  }
  return reply({ EC: 0, DT: [], pagination: { ...page.pagination, totalItems: 0, totalPages: 0 } });
};
const visit = (path: string) => {
  window.history.replaceState({}, "", `/s/may-wear${path}`);
  return render(<Provider store={store}><App /></Provider>);
};
const signIn = () => act(() => { store.dispatch(setUser({ userId: "21", customerId: "21", accountId: "9", email: "lan@example.test",
  token: "may-token", userRole: { name: "SUPER_ADMIN" } } as UserSession)); });
const internal = () => [...document.querySelectorAll("a[href^='/']")].map((link) => link.getAttribute("href")!);

describe("the storefront of another shop", () => {
  beforeEach(() => {
    vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    socket.io.mockClear(); urls.length = 0; filters = []; document.title = "HappyShop";
    shop = () => may();
    for (const client of [sharedApi, customerApi, adminApi]) client.defaults.adapter = adapter;
  });
  afterEach(() => { cleanup(); act(() => { store.dispatch(logout()); }); vi.restoreAllMocks(); });

  it("shows chosen photos before banners and collapses broken images", async () => {
    shop = () => may({ images: { "9": "https://res.cloudinary.com/shop/image/upload/v1/wood.jpg" }, home: [
      { type: "hero", style: "photo", title: "Mây", imageAssetId: "9", imageAlt: "Gỗ sồi" },
      { type: "story", title: "Giới thiệu", text: "Chuyện xưởng", imageAssetId: "9", imageAlt: "Tấm gỗ" },
    ] });
    visit("");
    const hero = await screen.findByAltText("Gỗ sồi");
    const story = screen.getByAltText("Tấm gỗ");
    expect(hero.getAttribute("src")).toContain("w_1152");
    expect(story.getAttribute("src")).toContain("w_960");
    expect(story).toHaveAttribute("height");
    expect(urls.some(url => url.includes("banner"))).toBe(false);
    fireEvent.error(story);
    fireEvent.error(hero);
    expect(screen.queryByAltText("Tấm gỗ")).toBeNull();
    expect(screen.queryByAltText("Gỗ sồi")).toBeNull();
    expect(screen.getByText("Chuyện xưởng")).toBeVisible();
  });

  it("tries the banner and then the newest product only once when photos break", async () => {
    const banner = vi.spyOn(banners, "readShopBanner").mockResolvedValue({ imageUrl: "/banner.jpg", name: "Ảnh bìa", url: "/products" });
    const list = vi.spyOn(shopProducts, "list").mockResolvedValue({
      page: 1, limit: 1, totalItems: 1, items: [{ ...chair, image: { url: "/chair.jpg" } }],
    });
    shop = () => may({ images: { "8": "/chosen.jpg" }, home: [
      { type: "hero", style: "photo", title: "Mây", imageAssetId: "8", imageAlt: "Ảnh đã chọn" },
    ] });
    visit("");
    fireEvent.error(await screen.findByAltText("Ảnh đã chọn"));
    fireEvent.error(await screen.findByAltText("Ảnh bìa"));
    fireEvent.error(await screen.findByAltText("Ghế mây"));
    expect(document.querySelector(".hs-block-hero__media")).toBeNull();
    expect(banner).toHaveBeenCalledTimes(1);
    expect(list).toHaveBeenCalledTimes(1);
  });

  it("dùng tên shop làm mô tả sau khi tải xong", async () => {
    const meta = document.createElement("meta");
    meta.name = "description";
    document.head.append(meta);
    try {
      visit("");
      expect(meta.content).toBe("Cửa hàng");
      expect(document.title).toBe("Cửa hàng");
      expect(await screen.findByRole("heading", { level: 1, name: "Mây" })).toBeVisible();
      expect(meta.content).toBe("Mây");
    } finally {
      meta.remove();
    }
  });

  it("waits for the shop before it shows or loads anything", async () => {
    let answer!: (value: unknown) => void;
    shop = () => new Promise((resolve) => { answer = resolve; });
    visit("");
    expect(screen.getByRole("status")).toHaveTextContent("Đang mở cửa hàng");
    await waitFor(() => expect(urls).toEqual(["/api/v1/shops/may-wear"]));
    await act(async () => answer(may()));
    expect(await screen.findByRole("heading", { level: 1, name: "Mây" })).toBeVisible();
    expect(document.title).toBe("Mây");
  });

  it("says so when the shop is not open, and never shows happyshop instead", async () => {
    shop = refuse(404, "STORE_NOT_FOUND");
    visit("/products");
    expect(await screen.findByRole("alert")).toHaveTextContent("Không tìm thấy cửa hàng");
    expect(document.body).not.toHaveTextContent(/happyshop/i);
    expect(screen.queryByRole("button")).toBeNull();
    expect(new Set(urls)).toEqual(new Set(["/api/v1/shops/may-wear"]));
  });

  it.each([[503, "STORE_UNAVAILABLE"], [404, "NOT_FOUND"]])("offers a retry when the shop cannot be read (%i %s)", async (status, code) => {
    shop = refuse(status, code);
    visit("");
    expect(await screen.findByRole("alert")).toHaveTextContent("Chưa mở được cửa hàng");
    shop = () => may();
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Mây" })).toBeVisible();
  });

  it.each([
    ["", "Mây"], ["/products", "Tất cả sản phẩm"], ["/product/5", "Ghế mây"], ["/cart", "Giỏ hàng của bạn"],
    ["/login", "Đăng nhập"], ["/register", "Đăng ký tài khoản"], ["/orders/user/21", /đơn hàng/i], ["/favorites", /yêu thích/i],
    ["/user-account/21", "Thông tin của bạn"],
  ])("shows page '%s' in the name of the shop and keeps every link and call inside it", async (path, title) => {
    if (path !== "/login" && path !== "/register") signIn();
    visit(path);
    expect(await screen.findByRole("heading", { level: 1, name: title })).toBeVisible();
    await waitFor(() => expect(document.querySelector("[aria-busy='true']")).toBeNull());
    expect(document.body.outerHTML).not.toMatch(/happyshop/i);
    expect(document.title).toBe("Mây");
    expect(document.body).toHaveTextContent("Mây");
    const links = internal();
    expect(links.length).toBeGreaterThan(0);
    expect(links.filter((href) => !/^\/s\/may-wear(\/|$)/.test(href))).toEqual([]);
    expect(links.filter((href) => /\/(about|contact|admin|studio)/.test(href))).toEqual([]);
    expect(urls.filter((url) => !url.startsWith("/api/v1/shops/may-wear"))).toEqual([]);
  });

  it("puts the colours and letters of the shop on the whole document, and takes them away again", async () => {
    const { unmount } = visit("");
    await screen.findByRole("link", { name: "Xem Ghế mây" });
    expect({ ...document.documentElement.dataset }).toMatchObject({ palette: "green", fontPair: "book" });
    unmount();
    expect({ ...document.documentElement.dataset }).toEqual({});
  });

  it("lays out the list and orders its filters the way the shop asked", async () => {
    const match = (code: string, label: string) => ({ code, label, how: "match", values: [{ code: "a", label: `${label} A` }] });
    filters = [match("material", "Chất liệu"), match("size", "Cỡ"), match("color", "Màu")];
    shop = () => may({ listing: { layout: "rows", facets: ["color", "size"] } });
    // A shared link may use a filter the shop does not offer. It still works and can be taken off.
    visit("/products?material=a");
    expect(await screen.findByText("Rộng: 60 cm")).toBeInTheDocument();
    expect(document.querySelector(".hs-product-grid--rows")).not.toBeNull();
    expect((await screen.findAllByRole("group")).map((group) => group.querySelector("legend")?.textContent)).toEqual(["Màu", "Cỡ"]);
    expect(screen.getByRole("button", { name: "Bỏ lọc Chất liệu: Chất liệu A" })).toBeVisible();
  });

  it.each([["galleryFirst", ["Mô tả", "Thông số"]], ["specsFirst", ["Thông số", "Mô tả"]]])("reads a product page %s", async (layout, order) => {
    shop = () => may({ detail: { layout } });
    Object.assign(chairPage, { description: "Đan tay", specs: chair.specs });
    visit("/product/5");
    await screen.findByRole("heading", { name: "Mô tả" });
    expect(screen.getAllByRole("heading", { level: 2 }).map(({ textContent }) => textContent).filter((text) => order.includes(text!))).toEqual(order);
  });

  it.each(["/admin", "/admin/login", "/studio", "/about", "/contact"])("has no page %s", async (path) => {
    signIn(); visit(path);
    expect(await screen.findByRole("heading", { level: 1, name: "Không tìm thấy trang" })).toBeVisible();
  });

  it("names a reviewer without a name after the shop", async () => {
    visit("/product/5");
    expect(await screen.findByText("Khách hàng Mây")).toBeVisible();
  });

  it("opens the chat connection for the shop on screen", async () => {
    signIn(); visit("/products");
    await waitFor(() => expect(socket.io).toHaveBeenCalled());
    expect(socket.io.mock.lastCall).toMatchObject([expect.any(String), { auth: { token: "may-token", storeId: "7" } }]);
  });

  it("returns to the product a customer had opened", async () => {
    visit("/products");
    fireEvent.click(await screen.findByRole("link", { name: "Xem Ghế mây" }));
    await screen.findByRole("heading", { level: 1, name: "Ghế mây" });
    act(() => window.history.back());
    await waitFor(() => expect(screen.getByRole("link", { name: "Xem Ghế mây" })).toHaveFocus());
  });

  it("links the products of the assistant to this shop", async () => {
    signIn(); visit("/cart");
    fireEvent.click(await screen.findByRole("button", { name: "Mở trợ lý sản phẩm" }));
    const question = screen.getByPlaceholderText(/^Ví dụ/);
    fireEvent.change(question, { target: { value: "ghế" } });
    fireEvent.submit(question.closest("form")!);
    await screen.findByRole("heading", { name: "Ghế mây" });
    expect(internal()).toContain("/s/may-wear/product/5");
    expect(urls).toContain("/api/v1/shops/may-wear/bot/chat");
  });

  it("tells a customer of another shop which password works here", async () => {
    visit("/login");
    expect(await screen.findByText(/tài khoản ở cửa hàng khác/)).toBeVisible();
  });
});
