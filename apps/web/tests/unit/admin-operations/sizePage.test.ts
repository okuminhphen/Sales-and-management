import { describe, expect, it } from "vitest";

import { normalizeSizeName } from "../../../src/pages/SizePage/SizePage";

describe("size payload", () => {
  it("trims the existing name contract without changing its casing", () => {
    expect(normalizeSizeName("  XL Tall  ")).toBe("XL Tall");
  });
});
