import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import FavoritesPage from "../../../src/pages/FavoritesPage/FavoritesPage";
import { getFavorites, setLikeAPI } from "../../../src/services/behaviorService";
vi.mock("../../../src/services/behaviorService", () => ({ getFavorites: vi.fn(), setLikeAPI: vi.fn() }));
vi.mock("../../../src/store/hooks", () => ({ useAppSelector: (selector: (state: unknown) => unknown) => selector({ user: { currentUser: { userId: "21" } } }) }));
const item = (id: string) => ({ id, name: `Sản phẩm ${id}`, price: "100.0000", images: [] });
const page = (number: number, ids: string[], pages = 1) => ({ items: ids.map(item), pagination: { page: number, totalItems: pages, totalPages: pages, limit: 20 } });
const open = () => render(<MemoryRouter><FavoritesPage /></MemoryRouter>);
beforeEach(() => vi.resetAllMocks());
it("shows a failed read with retry, then an explicit empty state", async () => {
  vi.mocked(getFavorites).mockRejectedValueOnce(new Error("offline")).mockResolvedValue(page(1, [], 0)); open();
  expect(await screen.findByRole("alert", { name: "Không thể tải yêu thích" })).toBeVisible();
  expect(screen.queryByText("Chưa có sản phẩm yêu thích")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Thử lại yêu thích" }));
  expect(await screen.findByText("Chưa có sản phẩm yêu thích")).toBeVisible();
});
it("loads more without duplicates and removes through a desired false state", async () => {
  vi.mocked(getFavorites).mockResolvedValueOnce(page(1, ["1"], 2)).mockResolvedValueOnce(page(2, ["1", "2"], 2)).mockResolvedValue(page(1, ["2"]));
  vi.mocked(setLikeAPI).mockResolvedValue({ data: { EC: 0, DT: false } } as never); open();
  fireEvent.click(await screen.findByRole("button", { name: "Xem thêm yêu thích" }));
  expect(await screen.findByRole("button", { name: "Bỏ thích Sản phẩm 2" })).toBeVisible();
  expect(screen.getAllByRole("button", { name: "Bỏ thích Sản phẩm 1" })).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: "Bỏ thích Sản phẩm 1" }));
  await waitFor(() => expect(screen.queryByRole("button", { name: "Bỏ thích Sản phẩm 1" })).not.toBeInTheDocument());
  expect(setLikeAPI).toHaveBeenCalledWith("1", false);
  await waitFor(() => expect(getFavorites).toHaveBeenLastCalledWith(1));
});
it("keeps a row after an uncertain removal and safely retries the same desired state", async () => {
  vi.mocked(getFavorites).mockResolvedValueOnce(page(1, ["1"])).mockResolvedValue(page(1, [], 0));
  vi.mocked(setLikeAPI).mockRejectedValueOnce(new Error("timeout")).mockResolvedValue({ data: { EC: 0, DT: false } } as never); open();
  fireEvent.click(await screen.findByRole("button", { name: "Bỏ thích Sản phẩm 1" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(/Chưa xác nhận/);
  fireEvent.click(screen.getByRole("button", { name: "Bỏ thích Sản phẩm 1" }));
  expect(await screen.findByText("Chưa có sản phẩm yêu thích")).toBeVisible();
  expect(vi.mocked(setLikeAPI).mock.calls).toEqual([["1", false], ["1", false]]);
});
