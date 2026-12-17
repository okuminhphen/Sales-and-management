import { beforeEach, describe, expect, it, vi } from "vitest";

import axios from "../../../src/middlewares/axiosConfig";

vi.mock("../../../src/middlewares/axiosConfig", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));

const draft = () => {
  const data = new FormData();
  data.set("name", "Áo cần phục hồi"); data.set("price", "120000.0000"); data.set("categoryId", "8");
  data.set("sizes", JSON.stringify([{ sizeId: "2" }]));
  return data;
};

describe("acknowledged product creation recovery (CAT01)", () => {
  beforeEach(() => {
    vi.resetAllMocks(); vi.resetModules(); sessionStorage.clear(); localStorage.clear();
    vi.mocked(axios.get).mockResolvedValue({ data: { EC: 0, DT: [] } } as never);
  });

  it("does not create a duplicate when an unresolved retained product is retried after a module reload", async () => {
    const retained: string[] = [];
    vi.mocked(axios.post).mockImplementation(async (url) => {
      if (url === "/product/create") {
        retained.push(String(73 + retained.length));
        return { data: { EC: 0, DT: { id: retained.at(-1) } } } as never;
      }
      throw new Error("Variant unavailable");
    });
    vi.mocked(axios.delete).mockRejectedValue(new Error("Rollback result unknown"));
    const firstClient = await import("../../../src/services/productService");
    await firstClient.createNewProduct(draft()).catch(() => undefined);
    expect(retained).toEqual(["73"]);
    // A fresh module represents a reload: an in-memory mutex alone cannot protect this retry.
    vi.resetModules();
    const reloadedClient = await import("../../../src/services/productService");
    await reloadedClient.createNewProduct(draft()).catch(() => undefined);
    expect(retained).toEqual(["73"]);
  });

  it("permits a fresh create after the failed attempt received a definitive successful rollback acknowledgement", async () => {
    const retained: string[] = [];
    let created = 0;
    let failedVariant = false;
    vi.mocked(axios.post).mockImplementation(async (url) => {
      if (url === "/product/create") {
        const id = String(73 + created++); retained.push(id);
        return { data: { EC: 0, DT: { id } } } as never;
      }
      if (!failedVariant) { failedVariant = true; throw new Error("Temporary variant error"); }
      return { data: { EC: 0, DT: { id: "81" } } } as never;
    });
    vi.mocked(axios.delete).mockImplementation(async (_url, config) => {
      const id = (config?.data as { id: string }).id;
      retained.splice(retained.indexOf(id), 1);
      return { data: { EC: 0, DT: null } } as never;
    });
    const client = await import("../../../src/services/productService");
    await expect(client.createNewProduct(draft())).rejects.toBeInstanceOf(Error);
    expect(retained).toEqual([]);
    const retried = await client.createNewProduct(draft());
    expect(retried.data.DT.id).toBe("74");
    expect(retained).toEqual(["74"]);
    expect(created).toBe(2);
  });
});
