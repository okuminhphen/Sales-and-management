import { beforeEach, describe, expect, it, vi } from "vitest";
import { getProductCategories } from "../../src/services/productService";

const boundary = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("../../src/middlewares/axiosConfig", () => ({
  default: boundary, customerApi: boundary, adminApi: boundary,
}));

const category = (id: number) => ({
  id: String(id), parentId: null, code: `CATEGORY-${id}`, name: `Category ${id}`,
  slug: `category-${id}`, description: null,
});
const pageResponse = (rows: unknown[], page: number, totalItems: number, limit = 100) => ({
  data: { EC: 0, EM: "OK", DT: rows, pagination: { page, limit, totalItems, totalPages: Math.ceil(totalItems / limit) } },
});

describe("product discovery catalog boundaries", () => {
  beforeEach(() => { boundary.get.mockReset(); });

  it("keeps category parent links and rejects cycles before building a recursive filter", async () => {
    boundary.get.mockResolvedValueOnce(pageResponse([category(1), { ...category(2), parentId: "1" }], 1, 2));
    expect(await getProductCategories()).toEqual([
      { id: "1", name: "Category 1", parentId: null }, { id: "2", name: "Category 2", parentId: "1" },
    ]);
    boundary.get.mockResolvedValueOnce(pageResponse([{ ...category(1), parentId: "2" }, { ...category(2), parentId: "1" }], 1, 2));
    await expect(getProductCategories()).rejects.toThrow();
  });

  it("rejects a lossy category parent ID", async () => {
    boundary.get.mockResolvedValue(pageResponse([{ ...category(1), parentId: 9007199254740992 }], 1, 1));
    await expect(getProductCategories()).rejects.toThrow();
  });

  it("makes categories after the first API page available to the storefront", async () => {
    boundary.get.mockImplementation(async (url: string, config: { params: { page: number; limit: number } }) => {
      expect(url).toBe("/category/read");
      const page = config.params.page;
      return pageResponse(Array.from({ length: page === 1 ? 100 : 5 }, (_, index) => category((page - 1) * 100 + index + 1)), page, 105);
    });

    const categories = await getProductCategories();

    expect(categories).toHaveLength(105);
    expect(categories[104]).toMatchObject({ id: "105", name: "Category 105" });
    expect(boundary.get.mock.calls.map(([, config]) => config.params)).toEqual([
      { page: 1, limit: 100 }, { page: 2, limit: 100 },
    ]);
  });

  it("rejects an incomplete category directory when a later page fails", async () => {
    const failure = new Error("Category page unavailable");
    boundary.get.mockResolvedValueOnce(pageResponse(Array.from({ length: 100 }, (_, index) => category(index + 1)), 1, 105));
    boundary.get.mockRejectedValueOnce(failure);

    await expect(getProductCategories()).rejects.toBe(failure);
  });

  it("does not interpret an EC error as an empty successful category directory", async () => {
    boundary.get.mockResolvedValue({ data: { EC: 1, EM: "Directory unavailable", DT: [] } });
    await expect(getProductCategories()).rejects.toThrow();
  });

  it.each([
    { ...category(1), id: "not-an-id" },
    { ...category(1), id: 9007199254740992 },
    { ...category(1), name: "   " },
    { ...category(1), name: null },
  ])("rejects malformed category rows instead of hiding them from the filter", async row => {
    boundary.get.mockResolvedValue(pageResponse([row], 1, 1));
    await expect(getProductCategories()).rejects.toThrow();
  });

  it("rejects duplicate categories even when the returned row count matches the total", async () => {
    boundary.get.mockResolvedValue(pageResponse([category(1), category(1)], 1, 2));
    await expect(getProductCategories()).rejects.toThrow();
  });

  it("rejects a shifted page with one duplicate and one missing ID despite an unchanged total", async () => {
    boundary.get.mockResolvedValueOnce(pageResponse(Array.from({ length: 100 }, (_, index) => category(index + 1)), 1, 105));
    boundary.get.mockResolvedValueOnce(pageResponse([100, 102, 103, 104, 105].map(category), 2, 105));
    await expect(getProductCategories()).rejects.toThrow();
  });

  it("rejects a short nonfinal page even if a longer last page restores the total count", async () => {
    boundary.get.mockResolvedValueOnce(pageResponse(Array.from({ length: 99 }, (_, index) => category(index + 1)), 1, 105));
    boundary.get.mockResolvedValueOnce(pageResponse([100, 101, 102, 103, 104, 105].map(category), 2, 105));
    await expect(getProductCategories()).rejects.toThrow();
  });

  it("rejects pagination metadata that uses a different limit than the requested page size", async () => {
    boundary.get.mockResolvedValueOnce(pageResponse(Array.from({ length: 50 }, (_, index) => category(index + 1)), 1, 100, 50));
    boundary.get.mockResolvedValueOnce(pageResponse(Array.from({ length: 50 }, (_, index) => category(index + 51)), 2, 100, 50));
    await expect(getProductCategories()).rejects.toThrow();
  });
});
