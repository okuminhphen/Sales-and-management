import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, type AxiosResponse } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

import VoucherPage from "../../../src/pages/VoucherPage/Voucher";
import {
  createVoucher,
  listVouchers,
  updateVoucher,
  updateVoucherStatus,
  type Voucher,
  type VoucherListData,
} from "../../../src/services/voucherService";

vi.mock("../../../src/services/voucherService", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../src/services/voucherService")>();
  return {
    ...actual,
    listVouchers: vi.fn(),
    createVoucher: vi.fn(),
    updateVoucher: vi.fn(),
    updateVoucherStatus: vi.fn(),
  };
});

const apiError = (status: number, code: string) =>
  new AxiosError(code, String(status), undefined, undefined, { status, data: { error: { code } } } as AxiosResponse);

const makeVoucher = (overrides: Partial<Voucher> = {}): Voucher => ({
  id: "10", code: "GIAM10", description: "Giảm mùa hè", discountType: "percent", discountValue: "10.0000",
  minOrderAmount: "200000.0000", maxDiscountAmount: "50000.0000", usageLimit: 100, perCustomerLimit: 2,
  usedCount: 5, startsAt: "2026-05-31T17:00:00.000Z", endsAt: "2026-06-30T16:59:00.000Z",
  status: "active", state: "running", updatedAt: "2026-05-20T08:00:00.000Z", ...overrides,
});

const pageData = (vouchers: Voucher[], page = 1, totalPages = 1, total = vouchers.length): VoucherListData => ({
  vouchers, pagination: { page, limit: 20, total, totalPages },
});

const fillCreateForm = (dialog: HTMLElement, overrides: Partial<Record<string, string>> = {}) => {
  const values = {
    code: "sale10", discountValue: "10", minOrderAmount: "200000", maxDiscountAmount: "50000",
    startsAt: "2026-06-01T00:00", endsAt: "2026-06-05T23:59", ...overrides,
  };
  for (const [name, value] of Object.entries(values)) {
    const control = dialog.querySelector<HTMLInputElement | HTMLSelectElement>(`[name="${name}"]`);
    if (control && value !== undefined) fireEvent.change(control, { target: { value } });
  }
};

describe("VoucherPage shop voucher management (spec 040)", () => {
  beforeEach(() => { vi.resetAllMocks(); });

  it("renders states in each row, recovers from error/empty, and sends search/state/page to API", async () => {
    const rows = [
      makeVoucher({ id: "1", code: "SAP1", state: "scheduled" }),
      makeVoucher({ id: "2", code: "CHAY1", state: "running" }),
      makeVoucher({ id: "3", code: "DUNG1", status: "inactive", state: "paused" }),
      makeVoucher({ id: "4", code: "HET1", state: "used_up" }),
      makeVoucher({ id: "5", code: "XONG1", state: "ended" }),
    ];
    vi.mocked(listVouchers)
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce(pageData([], 1, 0, 0))
      .mockResolvedValueOnce(pageData(rows, 1, 2, 25))
      .mockResolvedValueOnce(pageData([rows[2]], 2, 2, 25))
      .mockResolvedValueOnce(pageData([rows[2]], 1, 1, 1))
      .mockResolvedValueOnce(pageData([rows[1]], 1, 1, 1));

    render(<VoucherPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Thử lại" }));
    expect(await screen.findByRole("button", { name: "Tạo mã đầu tiên" })).toBeVisible();

    fireEvent.change(screen.getByLabelText("Trạng thái"), { target: { value: "running" } });
    const table = await screen.findByRole("table");
    for (const [code, label] of [
      ["SAP1", "Sắp chạy"], ["CHAY1", "Đang chạy"], ["DUNG1", "Tạm dừng"], ["HET1", "Hết lượt"], ["XONG1", "Đã kết thúc"],
    ] as const) {
      const row = within(table).getByText(code).closest("tr")!;
      expect(within(row).getByText(label)).toBeVisible();
    }

    fireEvent.click(screen.getByRole("button", { name: "Trang sau" }));
    await waitFor(() => expect(listVouchers).toHaveBeenCalledWith(expect.objectContaining({ page: 2, limit: 20 }), expect.anything()));

    fireEvent.change(screen.getByLabelText("Trạng thái"), { target: { value: "paused" } });
    await waitFor(() => expect(listVouchers).toHaveBeenCalledWith(expect.objectContaining({ page: 1, state: "paused" }), expect.anything()));

    fireEvent.change(screen.getByRole("searchbox", { name: "Tìm kiếm" }), { target: { value: "CHAY1" } });
    await waitFor(() => expect(listVouchers).toHaveBeenCalledWith(expect.objectContaining({ page: 1, q: "CHAY1" }), expect.anything()));
  });

  it("prefills VN dates on create, converts VN->UTC, hides max for fixed, and resets search/filter/page after create", async () => {
    vi.mocked(listVouchers).mockResolvedValue(pageData([makeVoucher()], 1, 2, 25));
    vi.mocked(createVoucher).mockResolvedValue(makeVoucher({ code: "SALE10" }));

    render(<VoucherPage />);
    await screen.findByRole("table");
    fireEvent.change(screen.getByLabelText("Trạng thái"), { target: { value: "paused" } });
    fireEvent.change(screen.getByRole("searchbox", { name: "Tìm kiếm" }), { target: { value: "OLD" } });
    await waitFor(() => expect(listVouchers).toHaveBeenCalledWith(
      expect.objectContaining({ page: 1, q: "OLD", state: "paused" }), expect.anything(),
    ));

    fireEvent.click(screen.getByRole("button", { name: "Tạo mã" }));
    const dialog = screen.getByRole("dialog");
    expect((within(dialog).getByLabelText(/Bắt đầu/i) as HTMLInputElement).value).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    expect((within(dialog).getByLabelText(/Kết thúc/i) as HTMLInputElement).value).toMatch(/^\d{4}-\d{2}-\d{2}T23:59$/);

    fillCreateForm(dialog);
    expect(within(dialog).getByLabelText(/Mã giảm giá/i)).toHaveValue("SALE10");
    expect(within(dialog).getByText("Giảm 10%, tối đa 50.000 ₫, cho đơn từ 200.000 ₫")).toBeVisible();

    fireEvent.change(within(dialog).getByLabelText(/Loại ưu đãi/i), { target: { value: "fixed" } });
    expect(within(dialog).queryByLabelText(/Giảm tối đa/i)).not.toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText(/Số tiền giảm/i), { target: { value: "40000" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Tạo mã" }));

    await waitFor(() => expect(createVoucher).toHaveBeenCalledWith({
      code: "SALE10", description: null, discountType: "fixed", discountValue: "40000",
      minOrderAmount: "200000", maxDiscountAmount: null, usageLimit: null, perCustomerLimit: null,
      startsAt: "2026-05-31T17:00:00.000Z", endsAt: "2026-06-05T16:59:00.000Z",
    }));
    await waitFor(() => expect(listVouchers).toHaveBeenLastCalledWith(
      { page: 1, limit: 20, q: "", state: "" }, expect.anything(),
    ));
    expect(screen.getByRole("searchbox", { name: "Tìm kiếm" })).toHaveValue("");
    expect(screen.getByLabelText("Trạng thái")).toHaveValue("");
  });

  it("links validation errors with aria-describedby and focuses the first invalid field", async () => {
    vi.mocked(listVouchers).mockResolvedValue(pageData([]));
    render(<VoucherPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Tạo mã" }));
    const dialog = screen.getByRole("dialog");

    fireEvent.click(within(dialog).getByRole("button", { name: "Tạo mã" }));
    const codeInput = within(dialog).getByLabelText(/Mã giảm giá/i);
    expect(codeInput).toHaveAttribute("aria-invalid", "true");
    const errorId = codeInput.getAttribute("aria-describedby")?.split(" ").find((id) => id.endsWith("-error"));
    expect(errorId && document.getElementById(errorId)).toHaveTextContent("Vui lòng nhập mã giảm giá.");
    expect(codeInput).toHaveFocus();

    fillCreateForm(dialog, { startsAt: "2026-06-10T10:00", endsAt: "2026-06-09T10:00" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Tạo mã" }));
    const endsAtInput = within(dialog).getByLabelText(/Kết thúc/i);
    expect(endsAtInput).toHaveAttribute("aria-invalid", "true");
    expect(endsAtInput).toHaveFocus();
    expect(createVoucher).not.toHaveBeenCalled();
  });

  it("handles edit without code, all three 409 conflicts, and preserves VOUCHER_CHANGED alert after reload", async () => {
    const existing = makeVoucher();
    vi.mocked(listVouchers).mockResolvedValue(pageData([existing]));
    vi.mocked(createVoucher).mockRejectedValueOnce(apiError(409, "VOUCHER_CODE_EXISTS"));
    vi.mocked(updateVoucher)
      .mockRejectedValueOnce(apiError(409, "VOUCHER_LIMIT_BELOW_USED"))
      .mockRejectedValueOnce(apiError(409, "VOUCHER_CHANGED"));

    render(<VoucherPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Tạo mã" }));
    let dialog = screen.getByRole("dialog");
    fillCreateForm(dialog);
    fireEvent.click(within(dialog).getByRole("button", { name: "Tạo mã" }));
    await waitFor(() => expect(within(dialog).getByLabelText(/Mã giảm giá/i)).toHaveAttribute("aria-invalid", "true"));
    expect(within(dialog).getByText(/đã tồn tại/i)).toBeVisible();
    fireEvent.click(within(dialog).getByRole("button", { name: "Hủy" }));

    fireEvent.click(screen.getByRole("button", { name: "Sửa mã GIAM10" }));
    dialog = screen.getByRole("dialog");
    expect(within(dialog).getByLabelText(/Mã giảm giá/i)).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText(/Tổng lượt dùng/i), { target: { value: "2" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Lưu thay đổi" }));

    await waitFor(() => expect(within(dialog).getByLabelText(/Tổng lượt dùng/i)).toHaveAttribute("aria-invalid", "true"));
    expect(updateVoucher).toHaveBeenCalledWith("10", expect.not.objectContaining({ code: expect.anything() }));
    expect(vi.mocked(updateVoucher).mock.calls[0][1].updatedAt).toBe(existing.updatedAt);
    expect(within(dialog).getByText(/thấp hơn số lượt đã dùng/i)).toBeVisible();
    expect(within(dialog).getByLabelText(/Tổng lượt dùng/i)).toHaveFocus();

    fireEvent.change(within(dialog).getByLabelText(/Tổng lượt dùng/i), { target: { value: "20" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Lưu thay đổi" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(listVouchers).toHaveBeenCalledTimes(2));
    await screen.findByRole("table");
    expect(screen.getByRole("alert")).toHaveTextContent(/người khác sửa/i);
  });

  it("confirms pause with existing-order notice, resumes directly, and prevents double-submit via ref lock", async () => {
    const active = makeVoucher({ id: "1", code: "ACT1", status: "active", state: "running" });
    const paused = makeVoucher({ id: "2", code: "PAU2", status: "inactive", state: "paused" });
    vi.mocked(listVouchers).mockResolvedValue(pageData([active, paused]));

    let resolveCreate!: (value: Voucher) => void;
    vi.mocked(createVoucher).mockImplementation(() => new Promise((resolve) => { resolveCreate = resolve; }));
    let resolveToggle!: (value: Voucher) => void;
    vi.mocked(updateVoucherStatus)
      .mockResolvedValueOnce({ ...active, status: "inactive", state: "paused" })
      .mockImplementationOnce(() => new Promise((resolve) => { resolveToggle = resolve; }));

    render(<VoucherPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Tạm dừng mã ACT1" }));
    const confirm = screen.getByRole("dialog");
    expect(within(confirm).getByText(/đơn đã đặt.*giữ ưu đãi/i)).toBeVisible();
    fireEvent.click(within(confirm).getByRole("button", { name: "Tạm dừng mã" }));
    await waitFor(() => expect(updateVoucherStatus).toHaveBeenCalledWith("1", { status: "inactive", updatedAt: active.updatedAt }));
    await waitFor(() => expect(listVouchers).toHaveBeenCalledTimes(2));
    await screen.findByText("Đã tạm dừng mã ACT1.");

    const resumeBtn = await screen.findByRole("button", { name: "Bật lại mã PAU2" });
    await waitFor(() => expect(resumeBtn).toBeEnabled());
    fireEvent.click(resumeBtn);
    fireEvent.click(resumeBtn);
    expect(updateVoucherStatus).toHaveBeenCalledTimes(2);
    resolveToggle({ ...paused, status: "active", state: "running" });
    await screen.findByText("Đã bật lại mã PAU2.");
    await waitFor(() => expect(listVouchers).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(screen.getByRole("button", { name: "Tạm dừng mã ACT1" })).toBeEnabled());

    fireEvent.click(screen.getByRole("button", { name: "Tạo mã" }));
    const formDialog = screen.getByRole("dialog");
    fillCreateForm(formDialog);
    const submitBtn = within(formDialog).getByRole("button", { name: "Tạo mã" });
    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn);
    expect(createVoucher).toHaveBeenCalledTimes(1);
    resolveCreate(makeVoucher({ code: "SALE10" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});
