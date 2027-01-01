import type { AxiosAdapter } from "axios";
import { afterEach, describe, expect, it } from "vitest";

import sharedApi from "../../../src/middlewares/axiosConfig";
import { getAllBannersService } from "../../../src/services/bannerService";
import { getAllCategorys } from "../../../src/services/categoryService";

const originalAdapter = sharedApi.defaults.adapter;

const paginatedAdapter = <T,>(expectedPath: string, allItems: T[], pageSize = 20): { adapter: AxiosAdapter; pagesRequested: number[] } => {
  const pagesRequested: number[] = [];
  const totalPages = Math.ceil(allItems.length / pageSize);
  const adapter: AxiosAdapter = async (config) => {
    expect(config.url).toBe(expectedPath);
    const page = Number((config.params as { page?: number } | undefined)?.page ?? 1);
    pagesRequested.push(page);
    const start = (page - 1) * pageSize;
    const slice = allItems.slice(start, start + pageSize);
    return {
      config,
      data: {
        EC: 0,
        EM: "OK",
        DT: slice,
        pagination: { page, limit: pageSize, totalItems: allItems.length, totalPages },
      },
      headers: {},
      status: 200,
      statusText: "OK",
    };
  };
  return { adapter, pagesRequested };
};

describe("paginated admin directories load every page without truncating at 20 (HYP-07)", () => {
  afterEach(() => {
    sharedApi.defaults.adapter = originalAdapter;
  });

  it("loads all 25 categories across two 20-item pages via getAllCategorys", async () => {
    const categories = Array.from({ length: 25 }, (_, index) => ({
      id: String(index + 1),
      name: `Danh mục ${index + 1}`,
      description: null,
    }));
    const { adapter, pagesRequested } = paginatedAdapter("/category/read", categories, 20);
    sharedApi.defaults.adapter = adapter;

    const response = await getAllCategorys();

    expect(pagesRequested).toEqual([1, 2]);
    expect(response.data.DT).toHaveLength(25);
    expect(response.data.DT.at(-1)).toEqual({ id: "25", name: "Danh mục 25", description: null });
  });

  it("loads all 25 banners across two 20-item pages via getAllBannersService", async () => {
    const banners = Array.from({ length: 25 }, (_, index) => ({
      id: String(index + 1),
      name: `Banner ${index + 1}`,
      status: "active",
      url: "/products",
      image: { url: `/banner-${index + 1}.jpg` },
    }));
    const { adapter, pagesRequested } = paginatedAdapter("/banner/read", banners, 20);
    sharedApi.defaults.adapter = adapter;

    const response = await getAllBannersService();

    expect(pagesRequested).toEqual([1, 2]);
    expect(response.data.DT).toHaveLength(25);
    expect(response.data.DT.at(-1)).toEqual(banners[24]);
  });
});
