import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, type InternalAxiosRequestConfig } from "axios";
import { StrictMode } from "react";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import ProductsPage from "../../../src/components/ProductsPage/ProductsPage";
import api from "../../../src/middlewares/axiosConfig";

type Row = { id: string; name: string; categoryId: string; minPrice: string; maxPrice: string; inStock: boolean };
const row = (id: number, change: Partial<Row> = {}): Row => ({
  id: String(id), name: `Áo ${String(id).padStart(2, "0")}`, categoryId: "1", minPrice: `${id}000.0000`, maxPrice: `${id}000.0000`, inStock: true, ...change,
});
const known = ["q", "sort", "page", "limit", "categoryId", "minPrice", "maxPrice", "inStock", "color", "size", "widthCm"];
const facets = [
  { code: "size", label: "Cỡ", how: "match", values: [{ code: "m", label: "M" }, { code: "l", label: "L" }] },
  { code: "color", label: "Màu", how: "match", values: Array.from({ length: 10 }, (_, index) => ({ code: `mau-${index}`, label: `Màu ${index}` })) },
  { code: "widthCm", label: "Rộng", how: "atMost", unit: "cm", min: 80, max: 240 },
];

const original = api.defaults.adapter;
let rows: Row[];
let categories: { id: string; name: string; parentId: string | null }[];
let down: string[];
let hold: { url: string; release: () => void }[] | null;
let asked: { url: string; query: URLSearchParams; signal?: InternalAxiosRequestConfig["signal"] }[];
const lists = () => asked.filter(({ url }) => url === "/products").map(({ query }) => query.toString());

/** Behaves like the API: it finds, sorts and pages, and refuses what it does not know. */
const answer = (url: string, query: URLSearchParams): [number, unknown] => {
  if (url === "/category/read") return [200, { EC: 0, EM: "", DT: categories,
    pagination: { page: 1, limit: 100, totalItems: categories.length, totalPages: 1 } }];
  const group = query.get("categoryId");
  if (group && !categories.some(({ id }) => id === group)) return [404, { error: { code: "CATEGORY_NOT_FOUND" } }];
  const within = (id: string) => !group || id === group || categories.find((item) => item.id === id)?.parentId === group;
  if (url === "/catalog/filters") {
    const direct = [...new Set(rows.map(({ categoryId }) => categoryId))].map((id) => ({ id, count: rows.filter(({ categoryId }) => categoryId === id).length }));
    return [200, { data: { categories: direct, minPrice: "1000.0000", maxPrice: "25000.0000", filters: facets } }];
  }
  const bad = [...new Set(query.keys())].filter((name) => !known.includes(name));
  if (query.has("page") && !/^[1-9]\d*$/.test(query.get("page")!)) bad.push("page");
  if (query.has("sort") && !["newest", "name_asc", "price_asc", "price_desc"].includes(query.get("sort")!)) bad.push("sort");
  if (bad.length > 0) return [400, { error: { code: "INVALID_INPUT", details: bad.map((name) => ({ path: [name], code: "x" })) } }];
  const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const found = rows.filter(({ name, categoryId }) => within(categoryId) && plain(name).includes(plain(query.get("q") ?? "")));
  if (query.get("sort") === "price_desc") found.reverse();
  const page = Number(query.get("page") ?? 1), limit = Number(query.get("limit") ?? 20);
  return [200, { data: { page, limit, totalItems: found.length, items: found.slice((page - 1) * limit, page * limit)
    .map((item) => ({ ...item, slug: item.id, productKind: "apparel", image: null })) } }];
};

function Probe() {
  const location = useLocation();
  const navigate = useNavigate();
  return <><output aria-label="URL">{location.pathname}{location.search}</output>
    <button onClick={() => navigate(-1)}>Back test</button><button onClick={() => navigate(1)}>Forward test</button></>;
}
const mount = (url = "/products", strict = false) => {
  const page = <MemoryRouter initialEntries={[url]}><Probe /><Routes>
    <Route path="/products" element={<ProductsPage />} /><Route path="/product/:id" element={<p>Chi tiết test</p>} /></Routes></MemoryRouter>;
  return render(strict ? <StrictMode>{page}</StrictMode> : page);
};
const cards = () => screen.queryAllByRole("link", { name: /^Xem / }).map((link) => link.getAttribute("aria-label"));
const address = () => screen.getByLabelText("URL").textContent;
const result = () => screen.getByRole("status", { name: "Kết quả tìm kiếm" });
const card = (name: string) => screen.findByRole("link", { name: `Xem ${name}` });

beforeEach(() => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  sessionStorage.clear();
  rows = Array.from({ length: 25 }, (_, index) => row(index + 1));
  categories = [{ id: "1", name: "Áo", parentId: null }, { id: "11", name: "Sơ mi", parentId: "1" }, { id: "2", name: "Quần", parentId: null }];
  down = []; hold = null; asked = [];
  api.defaults.adapter = async (config) => {
    const url = config.url!;
    const query = new URL(api.getUri(config), "http://localhost").searchParams;
    asked.push({ url, query, signal: config.signal });
    if (hold) await new Promise<void>((release) => { hold!.push({ url, release }); });
    if (down.includes(url)) throw new AxiosError("offline", "ERR_NETWORK", config);
    const [status, data] = answer(url, query);
    const response = { config, status, statusText: "", headers: {}, data };
    if (status >= 400) throw new AxiosError("refused", "ERR_BAD_REQUEST", config, null, response);
    return response;
  };
});
afterEach(() => { api.defaults.adapter = original; vi.restoreAllMocks(); });

describe("product list", () => {
  it("asks the server for one page at a time, whatever the number of products", async () => {
    mount();
    await card("Áo 01");
    expect(cards()).toHaveLength(12);
    expect(asked.map(({ url }) => url).sort()).toEqual(["/catalog/filters", "/category/read", "/products"]);
    expect(result()).toHaveTextContent("25 sản phẩm phù hợp. Trang 1 / 3.");
    expect(screen.getByRole("button", { name: "Trang trước" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Trang sau" }));
    await card("Áo 13");
    // The focus moves in an effect, just after the new rows are drawn.
    await waitFor(() => expect(screen.getByRole("heading", { name: "Kết quả" })).toHaveFocus());
    fireEvent.click(screen.getByRole("button", { name: "Trang sau" }));
    await card("Áo 25");
    expect(cards()).toEqual(["Xem Áo 25"]);
    expect(screen.getByRole("button", { name: "Trang sau" })).toBeDisabled();
    expect(lists()).toEqual(["limit=12", "page=2&limit=12", "page=3&limit=12"]);
  });

  it("keeps search, group, order and page in the address, and follows Back and Forward", async () => {
    mount("/products?page=3");
    await card("Áo 25");
    fireEvent.click(await screen.findByRole("button", { name: "Áo 25" }));
    await card("Áo 01");
    expect(address()).toBe("/products?category=1");
    const sort = screen.getByRole("combobox", { name: "Sắp xếp" });
    sort.focus();
    fireEvent.change(sort, { target: { value: "price-desc" } });
    await waitFor(() => expect(cards()[0]).toBe("Xem Áo 25"));
    expect(sort).toHaveFocus();
    const search = screen.getByRole("searchbox", { name: "Tìm sản phẩm" });
    fireEvent.change(search, { target: { value: " ao 0 " } });
    fireEvent.submit(search.closest("form")!);
    await waitFor(() => expect(cards()).toHaveLength(9));
    expect(address()).toBe("/products?category=1&sort=price-desc&search=ao+0");
    expect(lists().at(-1)).toBe("categoryId=1&sort=price_desc&q=ao+0&limit=12");
    fireEvent.click(screen.getByRole("button", { name: "Back test" }));
    await waitFor(() => expect(cards()).toHaveLength(12));
    expect(search).toHaveValue("");
    fireEvent.click(screen.getByRole("button", { name: "Forward test" }));
    await waitFor(() => expect(cards()).toHaveLength(9));
    expect(search).toHaveValue("ao 0");
  });

  it("counts a group together with the groups below it", async () => {
    rows = [row(1), row(2, { categoryId: "11" }), row(3, { categoryId: "11" }), row(4, { categoryId: "2" })];
    mount();
    expect(await screen.findByRole("button", { name: "Áo 3" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Tất cả sản phẩm 4" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Áo 3" }));
    await waitFor(() => expect(cards()).toHaveLength(3));
  });

  it("shows where a price starts and which product is sold out", async () => {
    rows = [row(1, { maxPrice: "9000.0000" }), row(2, { inStock: false })];
    mount();
    expect(await card("Áo 01")).toHaveTextContent("Từ 1.000 ₫");
    expect(await card("Áo 02")).toHaveTextContent("Hết hàng");
    expect(await card("Áo 02")).not.toHaveTextContent("Từ");
  });

  it("filters by several values, a price and a size, and removes them one by one", async () => {
    mount("/products?category=1&page=2");
    const medium = await screen.findByRole("checkbox", { name: "M" });
    medium.focus();
    fireEvent.click(medium);
    await waitFor(() => expect(address()).toBe("/products?category=1&size=m"));
    expect(medium).toHaveFocus();
    fireEvent.click(screen.getByRole("checkbox", { name: "L" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Chỉ hiện hàng còn" }));
    const from = screen.getByRole("textbox", { name: "Giá từ (₫)" });
    fireEvent.change(from, { target: { value: "490.000" } });
    fireEvent.blur(from);
    const width = screen.getByRole("textbox", { name: "Rộng tối đa (cm)" });
    fireEvent.change(width, { target: { value: "179,5" } });
    fireEvent.keyDown(width, { key: "Enter" });
    await waitFor(() => expect(lists().at(-1)).toBe("categoryId=1&size=m&size=l&inStock=true&minPrice=490000&widthCm=179.5&limit=12"));

    const chosen = screen.getByRole("list", { name: "Bộ lọc đang dùng" });
    expect(within(chosen).getAllByRole("button").map((button) => button.textContent)).toEqual(
      ["Cỡ: M", "Cỡ: L", "Còn hàng", "Từ 490.000 ₫", "Rộng tối đa 179,5 cm"]);
    fireEvent.click(within(chosen).getByRole("button", { name: "Bỏ lọc Cỡ: M" }));
    await waitFor(() => expect(address()).toBe("/products?category=1&size=l&inStock=true&minPrice=490000&widthCm=179.5"));
    fireEvent.click(screen.getByRole("button", { name: "Xóa bộ lọc" }));
    await waitFor(() => expect(address()).toBe("/products?category=1"));
    expect(width).toHaveValue("");
  });

  it("keeps what was typed when it is not a number, and says so", async () => {
    mount();
    const width = await screen.findByRole("textbox", { name: "Rộng tối đa (cm)" });
    fireEvent.change(width, { target: { value: "rộng" } });
    fireEvent.blur(width);
    expect(width).toHaveValue("rộng");
    expect(width).toHaveAccessibleDescription("Nhập một số.");
    expect(address()).toBe("/products");
  });

  it("shows the first values of a long filter and the rest on request", async () => {
    mount("/products?color=mau-9");
    const group = await screen.findByRole("group", { name: "Màu" });
    // A chosen value is never hidden.
    expect(within(group).getAllByRole("checkbox")).toHaveLength(9);
    expect(within(group).getByRole("checkbox", { name: "Màu 9" })).toBeChecked();
    fireEvent.click(within(group).getByRole("button", { name: "Xem thêm Màu" }));
    expect(within(group).getAllByRole("checkbox")).toHaveLength(10);
  });

  it("starts a new group without the filters of the old one", async () => {
    mount("/products?search=ao&color=mau-1&minPrice=1000");
    fireEvent.click(await screen.findByRole("button", { name: /^Quần/ }));
    await waitFor(() => expect(address()).toBe("/products?search=ao&category=2"));
    expect(await screen.findByText("Không tìm thấy sản phẩm")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Xem tất cả sản phẩm" }));
    await card("Áo 01");
    expect(address()).toBe("/products");
  });

  it.each([["page=0&sort=bad&search=ao", "search=ao"], ["search=ao&fbclid=abc&ramGb=8", "search=ao"], ["page=999&search=ao", "page=3&search=ao"]])(
    "opens %s without the parts the server refuses", async (typed, kept) => {
      mount(`/products?${typed}`);
      await screen.findAllByRole("link", { name: /^Xem / });
      expect(address()).toBe(`/products?${kept}`);
    });

  it("explains a group that is gone and clears only that filter", async () => {
    mount("/products?category=999&search=ao&sort=price-desc");
    expect(await screen.findByText("Danh mục này không còn khả dụng")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Bỏ lọc danh mục" }));
    await card("Áo 25");
    expect(address()).toBe("/products?search=ao&sort=price-desc");
  });

  it("offers a retry when the products cannot be loaded, and keeps the typed search", async () => {
    down = ["/products"];
    mount("/products?sort=price-desc");
    expect(await screen.findByRole("alert", { name: "Không thể tải sản phẩm" })).toBeVisible();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "chưa gửi" } });
    down = [];
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    await card("Áo 25");
    expect(screen.getByRole("searchbox")).toHaveValue("chưa gửi");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("still sells when the groups or the filters cannot be loaded", async () => {
    down = ["/category/read", "/catalog/filters"];
    mount("/products?category=1");
    await card("Áo 01");
    down = [];
    fireEvent.click(screen.getByRole("button", { name: "Tải lại bộ lọc" }));
    expect(await screen.findByRole("button", { name: "Áo 25" })).toBeVisible();
    expect(await screen.findByRole("checkbox", { name: "M" })).toBeVisible();
    expect(lists()).toHaveLength(1);
  });

  it("returns to the opened product, and leaves the focus to somebody who is already busy", async () => {
    mount("/products?page=2");
    fireEvent.click(await card("Áo 13"));
    await screen.findByText("Chi tiết test");
    fireEvent.click(screen.getByRole("button", { name: "Back test" }));
    await waitFor(() => expect(screen.getByRole("link", { name: "Xem Áo 13" })).toHaveFocus());
    expect(address()).toBe("/products?page=2");
    expect(window.scrollTo).toHaveBeenCalledTimes(1);

    fireEvent.click(await card("Áo 14"));
    await screen.findByText("Chi tiết test");
    hold = [];
    fireEvent.click(screen.getByRole("button", { name: "Back test" }));
    const sort = await screen.findByRole("combobox", { name: "Sắp xếp" });
    sort.focus();
    const waiting = hold; hold = null;
    await act(async () => waiting.forEach(({ release }) => release()));
    await card("Áo 14");
    expect(sort).toHaveFocus();
    expect(window.scrollTo).toHaveBeenCalledTimes(1);
  });

  it("shows the answer to the last question only, and stops asking when the page closes", async () => {
    const view = mount();
    await card("Áo 01");
    hold = [];
    const search = screen.getByRole("searchbox");
    for (const value of ["ao 01", "ao 02"]) {
      fireEvent.change(search, { target: { value } });
      fireEvent.submit(search.closest("form")!);
    }
    const [first, second] = hold; hold = null;
    await act(async () => second.release());
    await waitFor(() => expect(cards()).toEqual(["Xem Áo 02"]));
    await act(async () => first.release());
    expect(cards()).toEqual(["Xem Áo 02"]);
    hold = [];
    fireEvent.click(screen.getByRole("button", { name: "Back test" }));
    view.unmount();
    expect(asked.at(-1)!.signal!.aborted).toBe(true);
  });

  it("finishes loading when StrictMode replays its effects", async () => {
    mount("/products?category=1", true);
    await card("Áo 01");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("hides stale filters from the previous category while switching to a category whose filters fail", async () => {
    mount("/products?category=1");
    expect(await screen.findByRole("checkbox", { name: "M" })).toBeVisible();
    down = ["/catalog/filters"];
    fireEvent.click(screen.getByRole("button", { name: /^Quần/ }));
    expect(await screen.findByText(/Chưa tải đủ danh mục và bộ lọc/)).toBeVisible();
    expect(screen.queryByRole("checkbox", { name: "M" })).not.toBeInTheDocument();
  });

  it("formats ?sort=newest cleanly, ignores ?inStock=false chips and matches uppercase filter values", async () => {
    mount("/products?sort=newest&inStock=false&size=M");
    await card("Áo 01");
    expect(result()).toHaveTextContent(/Trang 1 \/ 3\. Mới nhất\.$/);
    const chosen = await screen.findByRole("list", { name: "Bộ lọc đang dùng" });
    expect(within(chosen).getAllByRole("button").map((button) => button.textContent)).toEqual(["Cỡ: M"]);
    expect(screen.queryByRole("button", { name: "Bỏ lọc Còn hàng" })).not.toBeInTheDocument();
  });
});
