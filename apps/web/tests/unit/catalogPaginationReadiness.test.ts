import { beforeEach, describe, expect, it, vi } from "vitest";
import { getProductById, getProducts } from "../../src/services/productService";

const boundary = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("../../src/middlewares/axiosConfig", () => ({
  default: boundary, customerApi: boundary, adminApi: boundary,
}));

const product = (id: number) => ({
  id: String(id), categoryId: "1", name: `Product ${id}`, slug: `product-${id}`,
  description: null, basePrice: "129000.0000", images: [],
});
const variant = (id: string) => ({
  id: String(Number(id) + 1000), productId: id, sizeId: "2", sizeName: "M",
});
const envelope = (DT: unknown) => ({ data: { EC: 0, EM: "OK", DT } });

describe("catalog pagination readiness", () => {
  beforeEach(() => { boundary.get.mockReset(); });

  it("loads all 105 catalog records using two page requests and no eager variants", async () => {
    boundary.get.mockImplementation(async (url: string, config?: { params?: { page?: number } }) => {
      if (url === "/product/read") {
        const page = config?.params?.page ?? 1;
        const start = page === 1 ? 1 : 101;
        const count = page === 1 ? 100 : 5;
        return {
          data: {
            EC: 0, EM: "OK", DT: Array.from({ length: count }, (_, index) => product(start + index)),
            pagination: { page, limit: 100, totalItems: 105, totalPages: 2 },
          },
        };
      }
      // Permit the existing implementation to expose truncation and N+1 behavior
      // through assertions, rather than stopping at an unexpected mock URL.
      const match = /^\/product\/(\d+)\/variants$/.exec(url);
      if (match) return envelope([variant(match[1])]);
      throw new Error(`Unexpected catalog URL: ${url}`);
    });

    const result = await getProducts();

    expect(result.data.DT).toHaveLength(105);
    expect(result.data.DT[104]).toMatchObject({ id: "105", name: "Product 105" });
    expect(boundary.get).toHaveBeenCalledTimes(2);
    expect(boundary.get.mock.calls.map(([url]) => url)).toEqual(["/product/read", "/product/read"]);
    expect(boundary.get.mock.calls.map(([, config]) => config.params)).toEqual([
      { page: 1, limit: 100 }, { page: 2, limit: 100 },
    ]);
  });

  it("still loads selectable variants for a product detail", async () => {
    boundary.get.mockImplementation(async (url: string) => {
      if (url === "/product/105") return envelope(product(105));
      if (url === "/product/105/variants") return envelope([variant("105")]);
      throw new Error(`Unexpected catalog URL: ${url}`);
    });

    const result = await getProductById("105");

    expect(result.data.DT).toMatchObject({
      id: "105", price: "129000.0000", sizes: [{ id: "2", name: "M", variantId: "1105" }],
    });
    expect(boundary.get.mock.calls.map(([url]) => url)).toEqual([
      "/product/105", "/product/105/variants",
    ]);
  });

  it("surfaces a failed subsequent page instead of presenting an incomplete catalog as complete", async () => {
    const unavailable = new Error("Second catalog page unavailable");
    boundary.get.mockImplementation(async (url: string, config?: { params?: { page?: number } }) => {
      if (url === "/product/read") {
        if (config?.params?.page === 2) throw unavailable;
        return {
          data: {
            EC: 0, EM: "OK", DT: Array.from({ length: 100 }, (_, index) => product(index + 1)),
            pagination: { page: 1, limit: 100, totalItems: 105, totalPages: 2 },
          },
        };
      }
      const match = /^\/product\/(\d+)\/variants$/.exec(url);
      if (match) return envelope([variant(match[1])]);
      throw new Error(`Unexpected catalog URL: ${url}`);
    });

    const outcome = await getProducts().then(() => null, (error: unknown) => error);
    expect(outcome).toBe(unavailable);
  });
});
