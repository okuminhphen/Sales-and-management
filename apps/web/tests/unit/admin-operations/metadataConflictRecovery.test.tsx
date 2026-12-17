import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Category from "../../../src/pages/CategoryPage/Category";
import { deleteCategory, getAllCategorys, updateCategory } from "../../../src/services/categoryService";

vi.mock("../../../src/services/categoryService", () => ({
  createCategory: vi.fn(), deleteCategory: vi.fn(), getAllCategorys: vi.fn(), updateCategory: vi.fn(),
}));
const row = { id: "7", name: "Áo", description: "Danh mục đang dùng" };
const rejectHttp = (status: number, message: string) => new AxiosError(message, "ERR_BAD_REQUEST", undefined, undefined, {
  status, data: { EC: -1, EM: message, DT: null }, headers: {}, statusText: "Conflict", config: {} as never,
});

describe("META01/META02 metadata conflicts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getAllCategorys).mockResolvedValue({ data: { EC: 0, DT: [row] } } as never);
  });

  it("retains the edited category draft on HTTP409 and permits a corrected retry", async () => {
    vi.mocked(updateCategory).mockRejectedValueOnce(rejectHttp(409, "Tên danh mục đã tồn tại"))
      .mockResolvedValueOnce({ data: { EC: 0, DT: null } } as never);
    render(<Category />);
    fireEvent.click(await screen.findByRole("button", { name: "Sửa Áo" }));
    fireEvent.change(screen.getByRole("textbox", { name: /Tên danh mục/ }), { target: { value: "Tên trùng" } });
    fireEvent.click(screen.getByRole("button", { name: "Lưu thay đổi" }));
    expect(await within(screen.getByRole("dialog")).findByRole("alert")).toHaveTextContent("Tên danh mục đã tồn tại");
    expect(screen.getByRole("textbox", { name: /Tên danh mục/ })).toHaveValue("Tên trùng");
    fireEvent.change(screen.getByRole("textbox", { name: /Tên danh mục/ }), { target: { value: "Áo mới" } });
    fireEvent.click(screen.getByRole("button", { name: "Lưu thay đổi" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(updateCategory).toHaveBeenLastCalledWith("7", { name: "Áo mới", description: "Danh mục đang dùng" });
  });

  it("keeps a referenced category in the directory when deletion is rejected", async () => {
    vi.mocked(deleteCategory).mockRejectedValue(rejectHttp(409, "Danh mục đang được sản phẩm sử dụng"));
    render(<Category />);
    fireEvent.click(await screen.findByRole("button", { name: "Xóa Áo" }));
    fireEvent.click(screen.getByRole("button", { name: "Xóa danh mục" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Danh mục đang được sản phẩm sử dụng");
    expect(screen.getByRole("button", { name: "Sửa Áo" })).toBeVisible();
  });

  it("refreshes stale category actions after another admin already deleted the category", async () => {
    vi.mocked(getAllCategorys).mockResolvedValueOnce({ data: { EC: 0, DT: [row] } } as never)
      .mockResolvedValue({ data: { EC: 0, DT: [] } } as never);
    vi.mocked(deleteCategory).mockRejectedValue(rejectHttp(404, "Danh mục không tồn tại"));
    render(<Category />);
    fireEvent.click(await screen.findByRole("button", { name: "Xóa Áo" }));
    fireEvent.click(screen.getByRole("button", { name: "Xóa danh mục" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Danh mục không tồn tại");
    await waitFor(() => expect(screen.queryByRole("button", { name: "Xóa Áo" })).not.toBeInTheDocument());
    expect(screen.getByText("Không có kết quả")).toBeVisible();
  });
});
