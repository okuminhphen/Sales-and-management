import { beforeEach, expect, it, vi } from "vitest";
import { adminApi } from "../../../src/middlewares/axiosConfig";
import { createStockRequest } from "../../../src/services/stockRequestService";
import { resolveStockRequestAttempt } from "../../../src/services/stockRequestRecovery";
vi.mock("../../../src/middlewares/axiosConfig", () => ({ adminApi: { post: vi.fn() } }));
const input = { fromBranchId: "1", toBranchId: "2", items: [{ productVariantId: "3", quantity: 2, note: null }] };
beforeEach(() => { sessionStorage.clear(); vi.resetAllMocks(); });
it("REQ01 does not repeat a stock request with an unknown acknowledgement after a module reload", async () => {
  vi.mocked(adminApi.post).mockRejectedValue(new Error("timeout after commit"));
  await createStockRequest(input).catch(() => undefined);
  vi.resetModules(); const reloaded = await import("../../../src/services/stockRequestService");
  await Promise.resolve().then(() => reloaded.createStockRequest(input)).catch(() => undefined);
  expect(adminApi.post).toHaveBeenCalledTimes(1);
});
it("REQ01 allows correction and retry after a definitive HTTP400 rejection", async () => {
  vi.mocked(adminApi.post).mockRejectedValueOnce({ response: { status: 400 } }).mockResolvedValue({ data: { EC: 0, DT: { id: "7" } } } as never);
  await createStockRequest(input).catch(() => undefined);
  await createStockRequest(input);
  expect(adminApi.post).toHaveBeenCalledTimes(2);
});
it("REQ01 does not let an old acknowledgement clear a newer unresolved intent after reconciliation", async () => {
  let acknowledge!: (value: unknown) => void;
  vi.mocked(adminApi.post).mockReturnValueOnce(new Promise(resolve => { acknowledge = resolve; }) as never)
    .mockReturnValueOnce(new Promise(() => {}));
  const old = createStockRequest(input);
  resolveStockRequestAttempt("1"); // explicit operator reconciliation
  void createStockRequest(input);
  acknowledge({ data: { EC: 0, DT: { id: "7" } } });
  await old;
  await Promise.resolve().then(() => createStockRequest(input)).catch(() => undefined);
  expect(adminApi.post).toHaveBeenCalledTimes(2);
});
