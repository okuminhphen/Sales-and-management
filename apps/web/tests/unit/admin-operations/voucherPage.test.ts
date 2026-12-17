import { describe, expect, it } from "vitest";

import { formatVoucherValue } from "../../../src/pages/VoucherPage/Voucher";

describe("voucher display mapping", () => {
  it("formats fixed and percent values from exact decimal strings", () => {
    expect(formatVoucherValue({ discount_type: "percent", discount_value: "10.0000" })).toBe("10%");
    expect(formatVoucherValue({ discount_type: "fixed", discount_value: "25000.0000" })).toBe("25.000 ₫");
  });
});
