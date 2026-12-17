import { beforeEach, describe, expect, it, vi } from "vitest";
const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("../../src/middlewares/axiosConfig", () => ({ customerApi: http }));
import { getOrderPaymentStatus } from "../../src/services/paymentService";
import { continueOrderPayment } from "../../src/services/orderPaymentFlow";

const status = (recovery?: unknown) => ({ data: { EC: 0, DT: { orderId: "9", paymentStatus: "unpaid", totalAmount: "100000.0000", amountPaid: "0.0000", ...(recovery === undefined ? {} : { recovery }) } } });
beforeEach(() => { vi.resetAllMocks(); sessionStorage.clear(); });
describe("payment recovery contract", () => {
  it("retains compatibility with a status response without recovery fields", async () => {
    http.get.mockResolvedValue(status());
    await expect(getOrderPaymentStatus("9")).resolves.toEqual(status());
  });
  it.each([null, {}, { action: "anything" }, { action: "resume", expiresAt: "2099-01-01" }, { action: "resume", requestKey: "with space", expiresAt: "2099-01-01" }, { action: "resume", requestKey: "valid", expiresAt: "bad-date" }])("rejects malformed recovery data (%#)", async recovery => {
    http.get.mockResolvedValue(status(recovery));
    await expect(getOrderPaymentStatus("9")).rejects.toThrow("Invalid payment recovery response");
  });
  it("does not send payment after the customer session changes during status verification", async () => {
    sessionStorage.setItem("token", "first");
    http.get.mockImplementation(async () => { sessionStorage.setItem("token", "second"); return status({ action: "pay" }); });
    const remember = vi.fn();
    await expect(continueOrderPayment("9", "key", remember, () => true)).rejects.toThrow("Payment session changed");
    expect(http.post).not.toHaveBeenCalled(); expect(remember).not.toHaveBeenCalled();
  });
  it("does not hand a provider redirect to an obsolete page", async () => {
    let current = true;
    http.get.mockResolvedValue(status({ action: "pay" }));
    http.post.mockImplementation(async () => { current = false; return { data: { vnpUrl: "https://pay.example.test/redirect" } }; });
    await expect(continueOrderPayment("9", "key", vi.fn(), () => current)).rejects.toThrow("Payment session changed");
  });
  it.each(["http://pay.example.test/", "javascript:alert(1)", "", null])("rejects unusable or unsafe provider redirects (%#)", async vnpUrl => {
    http.get.mockResolvedValue(status({ action: "pay" })); http.post.mockResolvedValue({ data: { vnpUrl } });
    await expect(continueOrderPayment("9", "key", vi.fn(), () => true)).rejects.toThrow();
  });
  it("uses the server-owned request key and returns a validated redirect", async () => {
    http.get.mockResolvedValue(status({ action: "resume", requestKey: "original-key", expiresAt: "2099-01-01T00:00:00.000Z" }));
    http.post.mockResolvedValue({ data: { vnpUrl: "https://pay.example.test/redirect" } });
    const remember = vi.fn();
    await expect(continueOrderPayment("9", "new-key", remember, () => true)).resolves.toEqual({ kind: "redirect", url: "https://pay.example.test/redirect" });
    expect(http.post).toHaveBeenCalledWith("/create-payment-url", { orderId: "9", requestKey: "original-key", locale: "vn" });
    expect(remember).toHaveBeenCalledWith("original-key");
  });
});
