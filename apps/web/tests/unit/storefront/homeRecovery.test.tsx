import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import Home, { HomeView, normalizeInternalPath } from "../../../src/components/Home/Home";
import product from "../../../src/store/slices/productSlice";
import { getProducts } from "../../../src/services/productService";
import { getActiveBannerService } from "../../../src/services/bannerService";

vi.mock("../../../src/services/productService", () => ({ getProducts: vi.fn(), createNewProduct: vi.fn(), deleteProduct: vi.fn(), updateProductAPI: vi.fn() }));
vi.mock("../../../src/services/bannerService", () => ({ getActiveBannerService: vi.fn() }));
const response = { data: { EC: 0, DT: [{ id: "1", name: "Áo có sẵn", price: "100.0000", images: [] }] } };
beforeEach(() => { vi.resetAllMocks(); vi.mocked(getActiveBannerService).mockResolvedValue({ data: { EC: 0, DT: [] } } as never); });
it("TC01 recovers the real Redux homepage after catalog failure and sends one retry", async () => {
  let finish!: (value: never) => void;
  vi.mocked(getProducts).mockRejectedValueOnce(new Error("offline")).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const store = configureStore({ reducer: { product } });
  render(<Provider store={store}><MemoryRouter><Home /></MemoryRouter></Provider>);
  expect(await screen.findByRole("alert", { name: "Không thể tải sản phẩm" })).toBeVisible();
  const retry = screen.getByRole("button", { name: "Thử tải lại sản phẩm" });
  fireEvent.click(retry); fireEvent.click(retry);
  expect(getProducts).toHaveBeenCalledTimes(2);
  await act(async () => finish(response as never));
  expect(await screen.findByRole("link", { name: "Xem Áo có sẵn" })).toBeVisible();
  expect(store.getState().product.status).toBe("succeeded");
});
it("TC05 falls back from remote hero to bundled hero, then a placeholder if that also fails", () => {
  render(<MemoryRouter><HomeView error={null} status="succeeded" products={[]} hero={{ imageUrl: "https://example.test/bad.jpg", name: "Ảnh hỏng", url: "/products" }} /></MemoryRouter>);
  const hero = screen.getByRole("img", { name: "Ảnh hỏng" });
  fireEvent.error(hero);
  expect(hero).not.toHaveAttribute("src", "https://example.test/bad.jpg");
  fireEvent.error(hero);
  expect(screen.getByRole("img", { name: "Chưa có ảnh cho Ảnh hỏng" })).toBeVisible();
});
it.each(["//evil.test", "/\\evil.test", "javascript:alert(1)", "https://evil.test"])("TC05 keeps hero navigation internal for %s", value => {
  expect(normalizeInternalPath(value)).toBe("/products");
});
it("TC02/03/04/06 exposes truthful catalogue entries and an empty state without a pretend newsletter", () => {
  render(<MemoryRouter><HomeView error={null} status="succeeded" products={[]} hero={null} /></MemoryRouter>);
  expect(screen.getByText("Chưa có sản phẩm nổi bật")).toBeVisible();
  expect(screen.queryByRole("textbox", { name: "Email nhận bản tin" })).not.toBeInTheDocument();
  expect(screen.queryByText("Sản phẩm dành cho bạn")).not.toBeInTheDocument();
  expect(screen.queryByText("Mới", { exact: true })).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: /Chọn theo mức giá/ })).toHaveAttribute("href", "/products?sort=price-asc");
  expect(screen.getByRole("link", { name: /Khám phá theo tên/ })).toHaveAttribute("href", "/products?sort=name-asc");
});
