import { describe, expect, it } from "vitest";

import {
  formatVoucherCondition,
  formatVoucherDiscount,
  formatVoucherUsage,
  VOUCHER_STATE_VIEW,
} from "../../../src/pages/VoucherPage/voucherDisplay";

describe("voucher display mapping", () => {
  it("formats percent and fixed discounts with optional cap from exact decimal strings", () => {
    expect(formatVoucherDiscount({
      discountType: "percent", discountValue: "10.0000", maxDiscountAmount: "50000.0000",
    })).toEqual({ main: "10%", sub: "Tối đa 50.000 ₫" });

    expect(formatVoucherDiscount({
      discountType: "percent", discountValue: "15.0000", maxDiscountAmount: null,
    })).toEqual({ main: "15%", sub: undefined });

    expect(formatVoucherDiscount({
      discountType: "fixed", discountValue: "25000.0000", maxDiscountAmount: null,
    })).toEqual({ main: "25.000 ₫" });
  });

  it("formats order conditions, usage counters, and all five voucher states", () => {
    expect(formatVoucherCondition({ minOrderAmount: "200000.0000", perCustomerLimit: 2 }))
      .toEqual({ main: "Đơn từ 200.000 ₫", sub: "Mỗi khách tối đa 2 lượt" });
    expect(formatVoucherCondition({ minOrderAmount: "0.0000", perCustomerLimit: null }))
      .toEqual({ main: "Mọi đơn hàng", sub: undefined });

    expect(formatVoucherUsage({ usedCount: 5, usageLimit: 100 })).toBe("5 / 100");
    expect(formatVoucherUsage({ usedCount: 0, usageLimit: null })).toBe("0 / Không giới hạn");

    expect(Object.fromEntries(Object.entries(VOUCHER_STATE_VIEW).map(([key, view]) => [key, view.label]))).toEqual({
      scheduled: "Sắp chạy",
      running: "Đang chạy",
      paused: "Tạm dừng",
      used_up: "Hết lượt",
      ended: "Đã kết thúc",
    });
  });
});
