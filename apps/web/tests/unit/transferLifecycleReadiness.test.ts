import { beforeEach, describe, expect, it, vi } from "vitest";

const boundary = vi.hoisted(() => ({ post: vi.fn(), get: vi.fn() }));
vi.mock("../../src/middlewares/axiosConfig", () => ({
  default: boundary,
  adminApi: boundary,
  customerApi: boundary,
}));

import * as transferService from "../../src/services/transferReceiptService";

type TransferCommand = (...args: unknown[]) => unknown;
const command = (name: string): TransferCommand => {
  const candidate = (transferService as unknown as Record<string, unknown>)[name];
  expect(candidate, `${name} must be implemented before validating its requests`).toBeTypeOf("function");
  return candidate as TransferCommand;
};

const receiptId = "9007199254740993";
const itemId = "9007199254740994";
const fullItem = { itemId, receivedQuantity: 3, lostQuantity: 0, nonSellableQuantity: 0 };
const damagedItem = { itemId, receivedQuantity: 1, lostQuantity: 1, nonSellableQuantity: 1 };

describe("transfer lifecycle readiness: existing backend command contract", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    boundary.post.mockResolvedValue({ data: { EC: 0, EM: "OK", DT: null } });
  });

  it("dispatches an approved receipt without coercing its bigint identifier", async () => {
    await command("dispatchTransferReceipt")(receiptId);
    expect(boundary.post).toHaveBeenCalledWith(`/transfer-receipts/${receiptId}/dispatch`);
  });

  it("completes full receipt using transfer item IDs and all quantity fields", async () => {
    await command("completeTransferReceipt")(receiptId, { items: [fullItem] });
    expect(boundary.post).toHaveBeenCalledWith(`/transfer-receipts/${receiptId}/complete`, { items: [fullItem] });
  });

  it("records loss or damage separately from full receipt and includes the reason", async () => {
    await command("recordTransferDiscrepancy")(receiptId, { items: [damagedItem], note: "  Thiếu và hỏng khi nhận  " });
    expect(boundary.post).toHaveBeenCalledWith(`/transfer-receipts/${receiptId}/record-discrepancy`, {
      items: [damagedItem], note: "Thiếu và hỏng khi nhận",
    });
  });

  it("approves a recorded discrepancy with an explicit trimmed approval note", async () => {
    await command("approveTransferDiscrepancy")(receiptId, "  Đã kiểm tra biên bản  ");
    expect(boundary.post).toHaveBeenCalledWith(`/transfer-receipts/${receiptId}/approve-discrepancy`, { note: "Đã kiểm tra biên bản" });
  });

  it.each(["0", "1/dispatch", "9223372036854775808"])("rejects invalid transfer ID %s before sending a command", (id) => {
    const dispatch = command("dispatchTransferReceipt");
    expect(() => dispatch(id)).toThrow();
    expect(boundary.post).not.toHaveBeenCalled();
  });

  it.each([
    [{ ...fullItem, itemId: "0" }],
    [{ ...fullItem, receivedQuantity: -1 }],
    [{ ...fullItem, receivedQuantity: 1.5 }],
    [{ ...fullItem, receivedQuantity: 2_147_483_648 }],
    [fullItem, fullItem],
    [],
  ])("rejects invalid full-receipt items %# before contacting the API", (...items) => {
    const complete = command("completeTransferReceipt");
    expect(() => complete(receiptId, { items })).toThrow();
    expect(boundary.post).not.toHaveBeenCalled();
  });

  it("does not submit damaged goods through the full-receipt endpoint", () => {
    const complete = command("completeTransferReceipt");
    expect(() => complete(receiptId, { items: [damagedItem] })).toThrow();
    expect(boundary.post).not.toHaveBeenCalled();
  });

  it("requires a real discrepancy when recording one", () => {
    const record = command("recordTransferDiscrepancy");
    expect(() => record(receiptId, { items: [fullItem], note: "Biên bản" })).toThrow();
    expect(boundary.post).not.toHaveBeenCalled();
  });

  it.each(["recordTransferDiscrepancy", "approveTransferDiscrepancy"])("rejects blank note for %s", (name) => {
    const operation = command(name);
    expect(() => operation(receiptId, name === "recordTransferDiscrepancy" ? { items: [damagedItem], note: "   " } : "   ")).toThrow();
    expect(boundary.post).not.toHaveBeenCalled();
  });
});
