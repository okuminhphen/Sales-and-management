import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { AxiosError, type InternalAxiosRequestConfig } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ProductsPage, { sortProducts } from "../../../src/components/ProductsPage/ProductsPage";
import productReducer from "../../../src/store/slices/productSlice";
import api from "../../../src/middlewares/axiosConfig";

const originalAdapter = api.defaults.adapter;
const product = (id: number, name = `Áo ${String(id).padStart(2, "0")}`, categoryId = "1", price = `${id}.0000`) => ({
  id: String(id), name, categoryId, basePrice: price, slug: `item-${id}`, description: null, images: [],
});
let products: ReturnType<typeof product>[];
let categories: { id: string; name: string; parentId?: string | null }[];
let productFailure: boolean;
let categoryFailure: boolean;
let requests: InternalAxiosRequestConfig[];
const response = (config: InternalAxiosRequestConfig, rows: unknown[]) => {
  const page = config.params?.page ?? 1;
  const limit = config.params?.limit ?? 20;
  return { config, status: 200, statusText: "OK", headers: {}, data: {
    EC: 0, EM: "OK", DT: rows.slice((page - 1) * limit, page * limit),
    pagination: { page, limit, totalItems: rows.length, totalPages: Math.ceil(rows.length / limit) },
  } };
};
function HistoryProbe() {
  const location = useLocation();
  const navigate = useNavigate();
  return <><output aria-label="URL">{location.pathname}{location.search}</output>
    <button onClick={() => navigate(-1)}>Back test</button><button onClick={() => navigate(1)}>Forward test</button></>;
}
const makeStore = () => configureStore({ reducer: { product: productReducer } });
function mount(url = "/products", store = makeStore()) {
  return { store, ...render(<Provider store={store}><MemoryRouter initialEntries={[url]}>
    <HistoryProbe /><Routes><Route path="/products" element={<ProductsPage />} /><Route path="/product/:id" element={<p>Chi tiết test</p>} /></Routes>
  </MemoryRouter></Provider>) };
}
const cardNames = () => screen.queryAllByRole("link", { name: /^Xem / }).map(link => link.getAttribute("aria-label"));
const submitSearch = (value: string) => {
  fireEvent.change(screen.getByRole("searchbox"), { target: { value } });
  fireEvent.click(screen.getByRole("button", { name: "Tìm kiếm" }));
};

describe("product discovery through Redux, router, services and HTTP adapter", () => {
  beforeEach(() => {
    vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    products = Array.from({ length: 25 }, (_, index) => product(index + 1));
    categories = [{ id: "1", name: "Áo" }, { id: "2", name: "Quần" }];
    productFailure = false; categoryFailure = false; requests = [];
    sessionStorage.clear();
    api.defaults.adapter = async config => {
      requests.push(config);
      if (config.url === "/category/read" && !categoryFailure) return response(config, categories);
      if (config.url === "/product/read" && !productFailure) return response(config, products);
      throw new AxiosError("Network unavailable", "ERR_NETWORK", config);
    };
  });
  afterEach(() => { api.defaults.adapter = originalAdapter; sessionStorage.clear(); vi.restoreAllMocks(); });

  it("includes direct and descendant products in parent filters and their counts", async () => {
    categories = [{ id: "1", name: "Áo", parentId: null }, { id: "11", name: "Sơ mi", parentId: "1" }, { id: "111", name: "Linen", parentId: "11" }, { id: "2", name: "Quần", parentId: null }];
    products = [product(1, "Áo cha", "1"), product(2, "Sơ mi con", "11"), product(3, "Linen cháu", "111"), product(4, "Quần ngoài", "2")];
    mount();
    fireEvent.click(await screen.findByRole("button", { name: /^Áo 3$/ }));
    expect(cardNames()).toEqual(["Xem Áo cha", "Xem Sơ mi con", "Xem Linen cháu"]);
    fireEvent.click(screen.getByRole("button", { name: /^Sơ mi 2$/ }));
    expect(cardNames()).toEqual(["Xem Sơ mi con", "Xem Linen cháu"]);
  });

  it("announces changed results and focuses their heading after search and pagination, without stealing draft focus", async () => {
    mount();
    await screen.findByRole("link", { name: "Xem Áo 01" });
    const search = screen.getByRole("searchbox"); search.focus();
    fireEvent.change(search, { target: { value: "ao" } });
    expect(search).toHaveFocus();
    fireEvent.submit(search.closest("form")!);
    expect(await screen.findByRole("status", { name: "Kết quả tìm kiếm" })).toHaveTextContent("25 sản phẩm phù hợp. Trang 1 / 3.");
    expect(screen.getByRole("heading", { name: /^Kết quả$/ })).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Trang sau" }));
    expect(screen.getByRole("status", { name: "Kết quả tìm kiếm" })).toHaveTextContent("Trang 2 / 3");
    expect(screen.getByRole("heading", { name: /^Kết quả$/ })).toHaveFocus();
  });

  it("restores focus to the opened card on Back after asynchronous catalog revalidation", async () => {
    mount("/products?page=2");
    fireEvent.click(await screen.findByRole("link", { name: "Xem Áo 13" }));
    await screen.findByText("Chi tiết test");
    expect(sessionStorage.getItem("product-directory-anchors")).toContain('"productId":"13"');
    fireEvent.click(screen.getByRole("button", { name: "Back test" }));
    await waitFor(() => expect(screen.getByRole("link", { name: "Xem Áo 13" })).toHaveFocus());
    expect(screen.getByLabelText("URL")).toHaveTextContent("page=2");
    expect(window.scrollTo).toHaveBeenCalled();
  });

  it("does not steal focus when the user starts another interaction while Back is refreshing", async () => {
    mount("/products?page=2");
    fireEvent.click(await screen.findByRole("link", { name: "Xem Áo 13" }));
    await screen.findByText("Chi tiết test");
    let finish!: () => void;
    api.defaults.adapter = async config => {
      if (config.url === "/category/read") return response(config, categories);
      return new Promise(resolve => { finish = () => resolve(response(config, products)); });
    };
    fireEvent.click(screen.getByRole("button", { name: "Back test" }));
    const sort = await screen.findByRole("combobox", { name: "Sắp xếp" });
    sort.focus();
    await act(async () => finish());
    expect(sort).toHaveFocus();
    expect(window.scrollTo).not.toHaveBeenCalled();
  });

  it("paginates 25 records as 12/12/1 without duplicates and enforces both boundaries", async () => {
    mount();
    await screen.findByRole("link", { name: "Xem Áo 01" });
    const seen = [...cardNames()];
    expect(seen).toHaveLength(12);
    expect(screen.getByRole("button", { name: "Trang trước" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Trang sau" }));
    expect(cardNames()).toHaveLength(12); seen.push(...cardNames());
    fireEvent.click(screen.getByRole("button", { name: "Trang sau" }));
    expect(cardNames()).toEqual(["Xem Áo 25"]); seen.push(...cardNames());
    expect(new Set(seen).size).toBe(25);
    expect(screen.getByRole("button", { name: "Trang sau" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Trang trước" }));
    expect(screen.getByText("Trang 2 / 3")).toBeVisible();
  });

  it("combines category/search/sort, resets the page and restores browser history", async () => {
    products.push(product(26, "Quần 26", "2"));
    mount("/products?page=3");
    await screen.findByRole("link", { name: "Xem Áo 25" });
    await screen.findByRole("button", { name: /^Áo/ });
    fireEvent.click(screen.getByRole("button", { name: /^Áo/ }));
    expect(screen.getByText("Trang 1 / 3")).toBeVisible();
    fireEvent.change(screen.getByRole("combobox", { name: "Sắp xếp" }), { target: { value: "price-desc" } });
    expect(cardNames()[0]).toBe("Xem Áo 25");
    submitSearch("ao 0");
    expect(cardNames()).toHaveLength(9);
    expect(cardNames()[0]).toBe("Xem Áo 09");
    expect(screen.getByLabelText("URL")).toHaveTextContent("category=1&sort=price-desc&search=ao+0");
    fireEvent.click(screen.getByRole("button", { name: "Back test" }));
    expect(screen.getByRole("searchbox")).toHaveValue("");
    expect(cardNames()[0]).toBe("Xem Áo 25");
    fireEvent.click(screen.getByRole("button", { name: "Forward test" }));
    expect(screen.getByRole("searchbox")).toHaveValue("ao 0");
    expect(cardNames()[0]).toBe("Xem Áo 09");
  });

  it("finds names with repeated, pasted and Unicode whitespace", async () => {
    products = [product(1, "Áo\u00a0  sơ mi trắng")];
    mount("/products?search=AO%20%20SO%09MI");
    expect(await screen.findByRole("link", { name: "Xem Áo sơ mi trắng" })).toBeVisible();
  });

  it("exposes category 105 and can filter it", async () => {
    categories = Array.from({ length: 105 }, (_, index) => ({ id: String(index + 1), name: `Danh mục ${index + 1}` }));
    products = [product(1, "Áo cuối danh mục", "105")];
    mount();
    fireEvent.click(await screen.findByRole("button", { name: /^Danh mục 105/ }));
    expect(screen.getByRole("link", { name: "Xem Áo cuối danh mục" })).toBeVisible();
    expect(screen.getByLabelText("URL")).toHaveTextContent("category=105");
  });

  it("retries categories independently while preserving URL, search draft and product results", async () => {
    categoryFailure = true;
    mount("/products?search=ao&sort=price-desc&category=1");
    const retry = await screen.findByRole("button", { name: "Thử lại danh mục" });
    expect(screen.getByRole("status", { name: "Kết quả tìm kiếm" })).toHaveTextContent("Chưa thể áp dụng bộ lọc danh mục");
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "chưa gửi" } });
    categoryFailure = false;
    fireEvent.click(retry);
    expect(await screen.findByRole("button", { name: /^Áo/ })).toBeVisible();
    expect(screen.getByRole("searchbox")).toHaveValue("chưa gửi");
    expect(cardNames()[0]).toBe("Xem Áo 25");
    expect(requests.filter(request => request.url === "/product/read")).toHaveLength(1);
  });

  it("waits for the full hierarchy before clamping a parent-category page", async () => {
    products.forEach(row => { row.categoryId = "11"; });
    let finishCategories!: () => void;
    api.defaults.adapter = async config => {
      if (config.url === "/category/read") return new Promise(resolve => {
        finishCategories = () => resolve(response(config, [{ id: "1", name: "Áo", parentId: null }, { id: "11", name: "Sơ mi", parentId: "1" }]));
      });
      return response(config, products);
    };
    const { store } = mount("/products?category=1&page=3");
    await waitFor(() => expect(store.getState().product.status).toBe("succeeded"));
    expect(screen.getByLabelText("URL")).toHaveTextContent("category=1&page=3");
    expect(screen.getByRole("status", { name: "Kết quả tìm kiếm" })).toHaveTextContent("Đang tải danh mục");
    await act(async () => finishCategories());
    expect(await screen.findByRole("link", { name: "Xem Áo 25" })).toBeVisible();
    expect(screen.getByLabelText("URL")).toHaveTextContent("category=1&page=3");
  });

  it("keeps focus on the sort control while announcing the new order", async () => {
    mount();
    await screen.findByRole("link", { name: "Xem Áo 01" });
    const sort = screen.getByRole("combobox", { name: "Sắp xếp" }); sort.focus();
    fireEvent.change(sort, { target: { value: "price-desc" } });
    expect(sort).toHaveFocus();
    expect(cardNames()[0]).toBe("Xem Áo 25");
    expect(screen.getByRole("status", { name: "Kết quả tìm kiếm" })).toHaveAttribute("aria-live", "polite");
  });

  it("refreshes cached products on returning from details without resetting filters", async () => {
    mount("/products?search=ao&category=1&sort=price-desc&page=2");
    fireEvent.click(await screen.findByRole("link", { name: "Xem Áo 13" }));
    await screen.findByText("Chi tiết test");
    products = products.filter(item => item.id !== "13");
    fireEvent.click(screen.getByRole("button", { name: "Back test" }));
    await waitFor(() => expect(screen.queryByRole("link", { name: "Xem Áo 13" })).not.toBeInTheDocument());
    expect(screen.getByLabelText("URL")).toHaveTextContent("search=ao&category=1&sort=price-desc&page=2");
    expect(cardNames()[0]).toBe("Xem Áo 12");
  });

  it("keeps cached results and draft on refresh failure, then updates changed prices on retry", async () => {
    mount("/products?search=ao&sort=price-asc");
    await screen.findByRole("link", { name: "Xem Áo 01" });
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "bản nhập chưa gửi" } });
    productFailure = true;
    fireEvent.click(screen.getByRole("button", { name: "Tải lại sản phẩm" }));
    expect(await screen.findByRole("alert", { name: "Chưa thể cập nhật sản phẩm" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Xem Áo 01" })).toBeVisible();
    expect(screen.getByRole("searchbox")).toHaveValue("bản nhập chưa gửi");
    productFailure = false;
    products[0].basePrice = "999.0000";
    fireEvent.click(screen.getByRole("button", { name: "Tải lại sản phẩm" }));
    await waitFor(() => expect(cardNames()[0]).toBe("Xem Áo 02"));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("searchbox")).toHaveValue("bản nhập chưa gửi");
  });

  it("keeps a loaded empty catalog visible during a later refresh", async () => {
    products = [];
    mount();
    await screen.findByText("Không tìm thấy sản phẩm");
    let finish!: () => void;
    api.defaults.adapter = config => new Promise(resolve => { finish = () => resolve(response(config, [])); });
    fireEvent.click(screen.getByRole("button", { name: "Tải lại sản phẩm" }));
    expect(screen.getByRole("searchbox")).toBeVisible();
    expect(screen.getByRole("button", { name: "Tải lại sản phẩm" })).toBeDisabled();
    await act(async () => finish());
  });

  it.each(["0", "-1", "abc", "1.5", "999", "1e2"])("normalizes page=%s and invalid sort to the displayed page", async page => {
    mount(`/products?page=${page}&sort=bad&search=ao`);
    await screen.findByRole("searchbox");
    const expectedPage = page === "999" ? "3" : "1";
    await waitFor(() => {
      const url = new URL(screen.getByLabelText("URL").textContent!, "http://localhost");
      expect(url.searchParams.get("sort")).toBeNull();
      expect(url.searchParams.get("page") ?? "1").toBe(expectedPage);
      expect(url.searchParams.get("search")).toBe("ao");
    });
    expect(screen.getByText(`Trang ${expectedPage} / 3`)).toBeVisible();
  });

  it("explains an unavailable category and clears only that filter on recovery", async () => {
    mount("/products?category=999&search=ao&sort=price-desc");
    const recovery = await screen.findByRole("button", { name: "Bỏ lọc danh mục" });
    expect(screen.getByText("Danh mục này không còn khả dụng.")).toBeVisible();
    fireEvent.click(recovery);
    expect(cardNames()[0]).toBe("Xem Áo 25");
    expect(screen.getByLabelText("URL")).toHaveTextContent("search=ao&sort=price-desc");
  });

  it("sorts exact decimal extremes in both directions and keeps invalid prices last", () => {
    const rows = [
      { id: "2", name: "B", price: "999999999999999.0002" },
      { id: "1", name: "A", price: "999999999999999.0001" },
      { id: "3", name: "C", price: "bad" },
    ];
    expect(sortProducts(rows, "price-asc").map(row => row.id)).toEqual(["1", "2", "3"]);
    expect(sortProducts(rows, "price-desc").map(row => row.id)).toEqual(["2", "1", "3"]);
    expect(rows.map(row => row.id)).toEqual(["2", "1", "3"]);
  });
});
