import { beforeEach, describe, expect, it, vi } from "vitest";

import axios from "../../../src/middlewares/axiosConfig";
import { createNewProduct, updateProductAPI } from "../../../src/services/productService";

vi.mock("../../../src/middlewares/axiosConfig", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));

const form = () => {
  const data = new FormData();
  data.set("name", "Áo đã đổi tên"); data.set("price", "120000.0000"); data.set("categoryId", "8");
  data.set("sizes", JSON.stringify([{ sizeId: "2" }]));
  return data;
};

describe("multi-step product mutation recovery", () => {
  beforeEach(() => { vi.resetAllMocks(); sessionStorage.clear(); });

  it("identifies the retained product when variant creation and compensation both fail (CAT01)", async () => {
    let retainedProduct: { id: string } | null = null;
    vi.mocked(axios.post).mockImplementation(async (url) => {
      if (url === "/product/create") {
        retainedProduct = { id: "73" };
        return { data: { EC: 0, DT: retainedProduct } } as never;
      }
      throw new Error("Variant service unavailable");
    });
    vi.mocked(axios.get).mockResolvedValue({ data: { EC: 0, DT: [] } } as never);
    vi.mocked(axios.delete).mockRejectedValue(new Error("Compensation unavailable"));
    const error = await createNewProduct(form()).catch(value => value);
    expect(retainedProduct).toEqual({ id: "73" });
    expect(error).toBeInstanceOf(Error);
    // The retained ID must reach the operator so a retry can recover it rather than create a duplicate.
    expect((error as Error).message).toMatch(/73/);
  });

  it("identifies the saved product after metadata commits but variant synchronization fails (CAT02)", async () => {
    const persisted = { id: "73", name: "Tên cũ" };
    vi.mocked(axios.put).mockImplementation(async () => {
      persisted.name = "Áo đã đổi tên";
      return { data: { EC: 0, DT: { id: persisted.id } } } as never;
    });
    vi.mocked(axios.get).mockResolvedValue({ data: { EC: 0, DT: [] } } as never);
    vi.mocked(axios.post).mockRejectedValue(new Error("Variant service unavailable"));
    const error = await updateProductAPI("73", form()).catch(value => value);
    expect(persisted.name).toBe("Áo đã đổi tên");
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toMatch(/73/);
    expect((error as Error).message).toMatch(/đã|saved|partial/i);
  });

  it("stops later writes and compensation when the issuing administrator changes during a create", async () => {
    sessionStorage.setItem("adminToken", "issuing-admin");
    vi.mocked(axios.post).mockImplementation(async () => {
      sessionStorage.setItem("adminToken", "new-admin");
      return { data: { EC: 0, DT: { id: "73" } } } as never;
    });
    vi.mocked(axios.get).mockResolvedValue({ data: { EC: 0, DT: [] } } as never);
    const result = await createNewProduct(form()).catch(error => error);
    expect(result).toBeInstanceOf(Error);
    expect(result.message).toMatch(/73/);
    expect(axios.post).toHaveBeenCalledTimes(1);
    expect(axios.delete).not.toHaveBeenCalled();
  });
});
