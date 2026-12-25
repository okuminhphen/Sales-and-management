import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ getCart: vi.fn() }));
vi.mock("../../src/services/cartService", () => mocks);
const modules = import.meta.glob("../../src/services/cartRead.ts");
const page = (number: number, count: number) => ({ data: { EC: 0, EM: "OK", DT: Array.from({ length: count }, (_, index) => ({
  id: String((number - 1) * 100 + index + 1), productId: "1", productVariantId: String((number - 1) * 100 + index + 1),
  name: "Product", price: "1.0000", images: [], choices: [{ code: "size", label: "Cỡ", value: "M" }], quantity: 1, catalogActive: true,
})), pagination: { page: number, limit: 100, totalItems: 101, totalPages: 2 } } });
async function read() {
  expect(modules["../../src/services/cartRead.ts"]).toBeTypeOf("function");
  const service = await modules["../../src/services/cartRead.ts"]() as { readCompleteCart: (id: string) => Promise<unknown[]> };
  return service.readCompleteCart("21");
}
beforeEach(() => vi.resetAllMocks());
it("reads beyond 100 cart lines before checkout or guest merge", async () => {
  mocks.getCart.mockResolvedValueOnce(page(1, 100)).mockResolvedValueOnce(page(2, 1));
  expect(await read()).toHaveLength(101);
  expect(mocks.getCart.mock.calls.map(call => call[1])).toEqual([1, 2]);
});
it("does not return a partial cart when a later page fails", async () => {
  mocks.getCart.mockResolvedValueOnce(page(1, 100)).mockRejectedValueOnce(new Error("offline"));
  await expect(read()).rejects.toThrow();
});
