import { act, render, screen, waitFor } from "@testing-library/react";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { MemoryRouter, useLocation } from "react-router-dom";
import { AxiosError, type InternalAxiosRequestConfig } from "axios";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import ProductsPage from "../../../src/components/ProductsPage/ProductsPage";
import productReducer, { fetchProducts } from "../../../src/store/slices/productSlice";
import api from "../../../src/middlewares/axiosConfig";

const originalAdapter = api.defaults.adapter;
const product = (id: number) => ({
  id: String(id), name: `Áo ${id}`, categoryId: "1", basePrice: `${id}.0000`,
  slug: `product-${id}`, description: null, images: [],
});
const response = (config: InternalAxiosRequestConfig, rows: unknown[]) => ({
  config, status: 200, statusText: "OK", headers: {}, data: {
    EC: 0, EM: "OK", DT: rows,
    pagination: { page: 1, limit: 100, totalItems: rows.length, totalPages: Math.ceil(rows.length / 100) },
  },
});
let finishRead: (rows: ReturnType<typeof product>[]) => void;
let failRead: () => void;
function LocationProbe() {
  const location = useLocation();
  return <output aria-label="Entry URL">{location.pathname}{location.search}</output>;
}
const mountWithOldCache = () => {
  const store = configureStore({ reducer: { product: productReducer } });
  store.dispatch(fetchProducts.pending("old-cache", undefined));
  store.dispatch(fetchProducts.fulfilled(Array.from({ length: 12 }, (_, index) => ({
    id: String(index + 1), name: `Áo ${index + 1}`, categoryId: "1", price: `${index + 1}.0000`, images: [],
  })), "old-cache", undefined));
  render(<Provider store={store}><MemoryRouter initialEntries={["/products?page=3&search=ao"]}>
    <LocationProbe /><ProductsPage />
  </MemoryRouter></Provider>);
  return store;
};

describe("product directory entry with stale cached pagination", () => {
  beforeEach(() => {
    sessionStorage.clear();
    api.defaults.adapter = async config => {
      if (config.url === "/category/read") return response(config, [{ id: "1", name: "Áo" }]);
      if (config.url !== "/product/read") throw new Error(`Unexpected URL: ${config.url}`);
      return new Promise((resolve, reject) => {
        finishRead = rows => resolve(response(config, rows));
        failRead = () => reject(new AxiosError("Network unavailable", "ERR_NETWORK", config));
      });
    };
  });
  afterEach(() => { api.defaults.adapter = originalAdapter; sessionStorage.clear(); });

  it("preserves requested page 3 until fresh data arrives even when the cache has only one page", async () => {
    const store = mountWithOldCache();
    await screen.findByRole("button", { name: /^Áo/ });
    expect(store.getState().product.status).toBe("loading");
    const urlDuringRead = screen.getByLabelText("Entry URL").textContent;
    await act(async () => { finishRead(Array.from({ length: 25 }, (_, index) => product(index + 1))); });
    await waitFor(() => expect(store.getState().product.status).toBe("succeeded"));

    expect(urlDuringRead).toBe("/products?page=3&search=ao");
    expect(screen.getByLabelText("Entry URL")).toHaveTextContent("/products?page=3&search=ao");
    expect(screen.getAllByRole("link", { name: /^Xem / })).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Xem Áo 25" })).toBeVisible();
  });

  it("keeps the requested page and cached results when entry revalidation fails", async () => {
    const store = mountWithOldCache();
    await screen.findByRole("button", { name: /^Áo/ });
    await act(async () => { failRead(); });
    await waitFor(() => expect(store.getState().product.status).toBe("failed"));

    expect(screen.getByLabelText("Entry URL")).toHaveTextContent("/products?page=3&search=ao");
    expect(screen.getAllByRole("link", { name: /^Xem / })).toHaveLength(12);
    expect(screen.getByRole("alert", { name: "Chưa thể cập nhật sản phẩm" })).toBeVisible();
    expect(screen.getByRole("searchbox")).toHaveValue("ao");
  });
});
