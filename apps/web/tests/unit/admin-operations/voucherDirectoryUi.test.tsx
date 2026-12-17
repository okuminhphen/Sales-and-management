import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import VoucherPage from "../../../src/pages/VoucherPage/Voucher";
import { getAllVouchers } from "../../../src/services/voucherService";

vi.mock("../../../src/services/voucherService", () => ({ getAllVouchers: vi.fn() }));
const entries = Array.from({ length: 105 }, (_, index) => ({
  id: String(index + 1), code: `V${String(index + 1).padStart(3, "0")}`, description: null,
  discount_type: index === 104 ? "percent" : "fixed", discount_value: index === 104 ? "12.5000" : "25000.0000",
  expires_at: "2099-10-19T17:00:00.000Z", min_order_value: "100000.0000", max_discount_amount: null, quantity: null,
}));

describe("read-only active voucher directory (VCH01/VCH02)", () => {
  beforeEach(() => { vi.resetAllMocks(); });

  it("shows and searches all105 active vouchers while retaining unlimited/null semantics and exact percentages", async () => {
    vi.mocked(getAllVouchers).mockResolvedValue({ data: { EC: 0, DT: entries } } as never);
    render(<VoucherPage />);
    const table = await screen.findByRole("table");
    expect(within(table).getAllByRole("row")).toHaveLength(106);
    expect(within(table).getAllByText("Không giới hạn")).toHaveLength(105);
    expect(within(table).getByText("12,5%")).toBeVisible();
    expect(screen.queryByRole("button", { name: /thêm|tạo|lưu|xóa voucher/i })).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole("searchbox", { name: "Tìm kiếm" }), { target: { value: "V105" } });
    expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(2);
    expect(screen.getByText("V105")).toBeVisible();
  });

  it("recovers from an unavailable public read-only directory without exposing mutation actions", async () => {
    vi.mocked(getAllVouchers).mockRejectedValueOnce(new Error("503"))
      .mockResolvedValueOnce({ data: { EC: 0, DT: [entries[104]] } } as never);
    render(<VoucherPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Thử lại" }));
    expect(await screen.findByText("V105")).toBeVisible();
    expect(screen.queryByRole("button", { name: /thêm|tạo|lưu|xóa voucher/i })).not.toBeInTheDocument();
  });
});
