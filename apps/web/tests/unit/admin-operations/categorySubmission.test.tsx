import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import Category from "../../../src/pages/CategoryPage/Category";
import { createCategory, getAllCategorys } from "../../../src/services/categoryService";

vi.mock("../../../src/services/categoryService", () => ({
  createCategory: vi.fn(), deleteCategory: vi.fn(), getAllCategorys: vi.fn(), updateCategory: vi.fn(),
}));

describe("category submission ownership (META03)", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it("persists only one category when the same form submits twice before React renders pending state", async () => {
    const stored: Array<{ id: string; name: string; description: string }> = [];
    const complete: Array<() => void> = [];
    vi.mocked(getAllCategorys).mockImplementation(async () => ({ data: { EC: 0, DT: [...stored] } }) as never);
    vi.mocked(createCategory).mockImplementation((payload) => new Promise(resolve => {
      const fields = payload as { name: string; description: string };
      complete.push(() => {
        stored.push({ id: String(stored.length + 1), name: String(fields.name), description: String(fields.description) });
        resolve({ data: { EC: 0, DT: stored.at(-1) } } as never);
      });
    }));
    const { container } = render(<Category />);
    await screen.findByText("Không có kết quả");
    fireEvent.click(screen.getByRole("button", { name: "Thêm danh mục" }));
    fireEvent.change(screen.getByRole("textbox", { name: /Tên danh mục/ }), { target: { value: "Danh mục mới" } });
    const form = container.querySelector("#category-form")!;
    act(() => { fireEvent.submit(form); fireEvent.submit(form); });
    await act(async () => { complete.forEach(finish => finish()); });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(stored).toEqual([{ id: "1", name: "Danh mục mới", description: "" }]);
    expect(screen.getAllByText("Danh mục mới")).toHaveLength(1);
  });
});
