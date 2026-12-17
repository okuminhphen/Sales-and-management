import { StrictMode } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { MemoryRouter, useLocation } from "react-router-dom";
import { AxiosError, type InternalAxiosRequestConfig } from "axios";
import { afterEach, beforeEach, expect, it } from "vitest";
import ProductsPage from "../../../src/components/ProductsPage/ProductsPage";
import productReducer from "../../../src/store/slices/productSlice";
import api from "../../../src/middlewares/axiosConfig";

const originalAdapter = api.defaults.adapter;
const item = (id: number, categoryId = "11") => ({ id: String(id), categoryId, name: `Áo ${id}`, slug: `ao-${id}`, basePrice: "100.0000", description: null, images: [] });
const tree = [{ id: "1", name: "Cha", parentId: null }, { id: "2", name: "Khác", parentId: null }, { id: "11", name: "Con", parentId: "1" }];
let categories = tree;
let rows = [item(1, "1"), item(2)];
const response = (config: InternalAxiosRequestConfig, data: unknown[], total = data.length) => ({ config, status: 200, statusText: "OK", headers: {}, data: {
  EC: 0, EM: "OK", DT: data, pagination: { page: config.params.page, limit: 100, totalItems: total, totalPages: Math.ceil(total / 100) },
} });
function URL() { const location = useLocation(); return <output aria-label="URL">{location.search}</output>; }
function mount(url = "/products?category=1", strict = false) {
  const store = configureStore({ reducer: { product: productReducer } });
  const content = <Provider store={store}><MemoryRouter initialEntries={[url]}><URL /><ProductsPage /></MemoryRouter></Provider>;
  return { store, ...render(strict ? <StrictMode>{content}</StrictMode> : content) };
}
beforeEach(() => {
  categories = tree; rows = [item(1, "1"), item(2)]; sessionStorage.clear();
  api.defaults.adapter = async config => response(config, config.url === "/category/read" ? categories : rows);
});
afterEach(() => { api.defaults.adapter = originalAdapter; sessionStorage.clear(); });

it("refreshes a moved subtree and its counts together with products, keeping the search draft", async () => {
  mount();
  await screen.findByRole("link", { name: "Xem Áo 2" });
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "chưa gửi" } });
  categories = tree.map(row => row.id === "11" ? { ...row, parentId: "2" } : row);
  fireEvent.click(screen.getByRole("button", { name: "Tải lại sản phẩm" }));
  await waitFor(() => expect(screen.queryByRole("link", { name: "Xem Áo 2" })).not.toBeInTheDocument());
  expect(screen.getByRole("button", { name: "Cha 1" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Khác 1" })).toBeVisible();
  expect(screen.getByRole("searchbox")).toHaveValue("chưa gửi");
  expect(screen.getByLabelText("URL")).toHaveTextContent("category=1");
});

it("waits for the refreshed hierarchy before clamping a requested page", async () => {
  rows = Array.from({ length: 25 }, (_, i) => item(i + 1));
  mount("/products?category=1&page=3");
  await screen.findByRole("link", { name: "Xem Áo 25" });
  let finish!: () => void;
  api.defaults.adapter = async config => config.url === "/category/read"
    ? new Promise(resolve => { finish = () => resolve(response(config, categories)); })
    : response(config, rows);
  fireEvent.click(screen.getByRole("button", { name: "Tải lại sản phẩm" }));
  await screen.findByText("Đang áp dụng danh mục");
  expect(screen.getByLabelText("URL")).toHaveTextContent("page=3");
  await act(async () => finish());
  expect(await screen.findByRole("link", { name: "Xem Áo 25" })).toBeVisible();
});

it("shows a failed refreshed hierarchy without a partial filtered list and retries it", async () => {
  mount(); await screen.findByRole("link", { name: "Xem Áo 2" });
  api.defaults.adapter = async config => {
    if (config.url === "/category/read") throw new AxiosError("offline", "ERR_NETWORK", config);
    return response(config, rows);
  };
  fireEvent.click(screen.getByRole("button", { name: "Tải lại sản phẩm" }));
  await screen.findByText("Chưa thể áp dụng danh mục");
  expect(screen.queryByRole("link", { name: "Xem Áo 2" })).not.toBeInTheDocument();
  api.defaults.adapter = async config => response(config, config.url === "/category/read" ? categories : rows);
  fireEvent.click(screen.getByRole("button", { name: "Thử lại danh mục" }));
  expect(await screen.findByRole("link", { name: "Xem Áo 2" })).toBeVisible();
});

it("aborts in-flight category/product pages on unmount and does not start queued pages", async () => {
  const inFlight: InternalAxiosRequestConfig[] = [];
  const release: (() => void)[] = [];
  const started: number[] = [];
  api.defaults.adapter = async config => {
    if (config.url === "/product/read" && config.params.page === 1) return response(config, Array.from({ length: 100 }, (_, i) => item(i + 1)), 1000);
    inFlight.push(config);
    if (config.url === "/product/read") started.push(config.params.page);
    return new Promise(resolve => release.push(() => resolve(response(config, config.url === "/category/read" ? tree : Array.from({ length: 100 }, (_, i) => item((config.params.page - 1) * 100 + i + 1)), config.url === "/category/read" ? tree.length : 1000))));
  };
  const view = mount();
  await waitFor(() => expect(started).toHaveLength(4));
  view.unmount();
  const aborted = inFlight.map(config => config.signal?.aborted);
  await act(async () => { release.forEach(resolve => resolve()); });
  expect(aborted).toEqual([true, true, true, true, true]);
  expect(started).toEqual([2, 3, 4, 5]);
});

it("still finishes fresh reads when StrictMode replays mount effects", async () => {
  mount("/products?category=1", true);
  expect(await screen.findByRole("link", { name: "Xem Áo 2" })).toBeVisible();
  expect(screen.queryByText("Không thể tải sản phẩm")).not.toBeInTheDocument();
});
