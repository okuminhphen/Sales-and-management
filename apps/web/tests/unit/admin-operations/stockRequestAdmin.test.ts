import { describe, expect, it } from "vitest";

import { normalizeRejectNote } from "../../../src/pages/StockRequestAdminPage/StockRequestAdminPage";

describe("stock request review", () => {
  it("normalizes the audited rejection note without replacing its content", () => {
    expect(normalizeRejectNote("  Không đủ tồn kho  ")).toBe("Không đủ tồn kho");
  });
});
