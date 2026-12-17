import { beforeEach, describe, expect, it, vi } from "vitest";
import { getProductAvailability } from "../../src/services/productService";
const boundary = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("../../src/middlewares/axiosConfig", () => ({ default: boundary }));
describe("public availability contract", () => {
  beforeEach(() => boundary.get.mockReset());
  it("preserves exact variant IDs and rejects malformed quantities instead of assuming stock", async () => {
    boundary.get.mockResolvedValue({ data: { EC: 0, DT: [{ variantId: "9007199254740993", available: 3 }] } });
    expect(await getProductAvailability("7")).toEqual([{ variantId: "9007199254740993", available: 3 }]);
    for (const available of [-1, "3", 1.5, Number.MAX_SAFE_INTEGER + 1]) {
      boundary.get.mockResolvedValue({ data: { EC: 0, DT: [{ variantId: "21", available }] } });
      await expect(getProductAvailability("7")).rejects.toThrow();
    }
    boundary.get.mockResolvedValue({ data: { EC: -1, DT: [] } });
    await expect(getProductAvailability("7")).rejects.toThrow();
  });
});
