import { AxiosError, type AxiosResponse } from "axios";
import { describe, expect, it } from "vitest";

import {
  buildVoucherUpdateInput,
  createEmptyVoucherForm,
  defaultVoucherWindow,
  summarizeVoucherForm,
  validateVoucherForm,
  voucherToForm,
  type VoucherFormState,
} from "../../../src/pages/VoucherPage/voucherFormData";
import { voucherProblem, type Voucher } from "../../../src/services/voucherService";

const validPercentForm: VoucherFormState = {
  code: "  tet_2027-a ",
  description: "Ưu đãi đầu năm",
  discountType: "percent",
  discountValue: "10",
  minOrderAmount: "200.000",
  maxDiscountAmount: "50.000",
  usageLimit: "100",
  perCustomerLimit: "2",
  startsAt: "2026-06-01T00:00",
  endsAt: "2026-06-02T23:59",
};

const problemError = (status: number, code?: string) =>
  new AxiosError(code ?? "ERR", String(status), undefined, undefined, {
    status,
    data: code ? { error: { code } } : {},
  } as AxiosResponse);

describe("voucherFormData validation, defaults, payloads, summary, and error translation", () => {
  it("prefills create window with current VN minute and 30 days later at 23:59", () => {
    const now = new Date("2026-12-31T17:30:45.000Z"); // 2027-01-01 00:30 VN
    expect(defaultVoucherWindow(now)).toEqual({
      startsAt: "2027-01-01T00:30",
      endsAt: "2027-01-31T23:59",
    });
    const draft = createEmptyVoucherForm(now);
    expect(draft.startsAt).toBe("2027-01-01T00:30");
    expect(draft.endsAt).toBe("2027-01-31T23:59");
    expect(draft.minOrderAmount).toBe("0");
  });

  it("builds a create payload with uppercase code, integer strings, and VN-to-UTC timestamps", () => {
    const result = validateVoucherForm(validPercentForm, "create");
    expect(result).toEqual({
      ok: true,
      mode: "create",
      payload: {
        code: "TET_2027-A",
        description: "Ưu đãi đầu năm",
        discountType: "percent",
        discountValue: "10",
        minOrderAmount: "200000",
        maxDiscountAmount: "50000",
        usageLimit: 100,
        perCustomerLimit: 2,
        startsAt: "2026-05-31T17:00:00.000Z",
        endsAt: "2026-06-02T16:59:00.000Z",
      },
    });
  });

  it("sends maxDiscountAmount: null for fixed vouchers and omits code on edit with updatedAt", () => {
    const fixedForm: VoucherFormState = {
      ...validPercentForm,
      description: "   ",
      discountType: "fixed",
      discountValue: "50000",
      minOrderAmount: "",
      maxDiscountAmount: "99999",
      usageLimit: "",
      perCustomerLimit: "",
    };
    const created = validateVoucherForm(fixedForm, "create");
    expect(created.ok && created.payload.maxDiscountAmount).toBeNull();
    expect(created.ok && created.payload.minOrderAmount).toBe("0");
    expect(created.ok && created.payload.description).toBeNull();
    expect(created.ok && created.payload.usageLimit).toBeNull();
    expect(created.ok && created.payload.perCustomerLimit).toBeNull();

    const edited = validateVoucherForm(fixedForm, "edit");
    expect(edited.ok).toBe(true);
    if (edited.ok && edited.mode === "edit") {
      const updateBody = buildVoucherUpdateInput(edited.payload, "2026-05-01T10:00:00.000Z");
      expect("code" in updateBody).toBe(false);
      expect(updateBody.updatedAt).toBe("2026-05-01T10:00:00.000Z");
      expect(updateBody.maxDiscountAmount).toBeNull();
    }
  });

  it("converts a Voucher DTO into editable Vietnam local form fields", () => {
    const voucher: Voucher = {
      id: "1",
      code: "SALE10",
      description: null,
      discountType: "percent",
      discountValue: "10.0000",
      minOrderAmount: "200000.0000",
      maxDiscountAmount: "50000.0000",
      usageLimit: 50,
      perCustomerLimit: null,
      usedCount: 3,
      startsAt: "2026-05-31T17:00:00.000Z",
      endsAt: "2026-06-01T16:59:00.000Z",
      status: "active",
      state: "running",
      updatedAt: "2026-05-01T00:00:00.000Z",
    };
    expect(voucherToForm(voucher)).toEqual({
      code: "SALE10",
      description: "",
      discountType: "percent",
      discountValue: "10",
      minOrderAmount: "200000",
      maxDiscountAmount: "50000",
      usageLimit: "50",
      perCustomerLimit: "",
      startsAt: "2026-06-01T00:00",
      endsAt: "2026-06-01T23:59",
    });
  });

  it("rejects every invalid code, percent, fixed money, limit, and date ordering case", () => {
    const check = (patch: Partial<VoucherFormState>, field: keyof VoucherFormState) => {
      const result = validateVoucherForm({ ...validPercentForm, ...patch }, "create");
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.errors[field]).toBeTruthy();
    };

    check({ code: "" }, "code");
    check({ code: "AB" }, "code");
    check({ code: "A".repeat(51) }, "code");
    check({ code: "GIAM 10" }, "code");
    check({ code: "GIẢM10" }, "code");

    check({ discountType: "percent", discountValue: "" }, "discountValue");
    check({ discountType: "percent", discountValue: "0" }, "discountValue");
    check({ discountType: "percent", discountValue: "101" }, "discountValue");
    check({ discountType: "percent", discountValue: "10.5" }, "discountValue");

    check({ discountType: "fixed", discountValue: "" }, "discountValue");
    check({ discountType: "fixed", discountValue: "0" }, "discountValue");
    check({ discountType: "fixed", discountValue: "-5000" }, "discountValue");
    check({ discountType: "fixed", discountValue: "5000.5" }, "discountValue");

    check({ discountType: "percent", maxDiscountAmount: "0" }, "maxDiscountAmount");
    check({ discountType: "percent", maxDiscountAmount: "100.5" }, "maxDiscountAmount");
    check({ minOrderAmount: "-100" }, "minOrderAmount");
    check({ minOrderAmount: "100.5" }, "minOrderAmount");
    check({ usageLimit: "0" }, "usageLimit");
    check({ usageLimit: "2.5" }, "usageLimit");
    check({ perCustomerLimit: "0" }, "perCustomerLimit");
    check({ perCustomerLimit: "-1" }, "perCustomerLimit");

    check({ startsAt: "" }, "startsAt");
    check({ endsAt: "" }, "endsAt");
    check({ startsAt: "2026-06-02T10:00", endsAt: "2026-06-02T10:00" }, "endsAt");
    check({ startsAt: "2026-06-02T10:00", endsAt: "2026-06-01T10:00" }, "endsAt");
  });

  it("renders readable live summaries and translates error.code responses in voucherProblem", () => {
    expect(summarizeVoucherForm(validPercentForm)).toBe("Giảm 10%, tối đa 50.000 ₫, cho đơn từ 200.000 ₫");
    expect(summarizeVoucherForm({
      ...validPercentForm, discountType: "fixed", discountValue: "30000", minOrderAmount: "0",
    })).toBe("Giảm 30.000 ₫, cho mọi đơn hàng");
    expect(summarizeVoucherForm({ ...validPercentForm, discountValue: "" })).toContain("Nhập mức giảm");

    expect(voucherProblem(problemError(409, "VOUCHER_CODE_EXISTS"), "fallback").message).toContain("tồn tại");
    expect(voucherProblem(problemError(409, "VOUCHER_CHANGED"), "fallback").message).toContain("người khác");
    expect(voucherProblem(problemError(409, "VOUCHER_LIMIT_BELOW_USED"), "fallback").message).toContain("đã dùng");
    expect(voucherProblem(problemError(404, "VOUCHER_NOT_FOUND"), "fallback").message).toContain("Không tìm thấy");
    expect(voucherProblem(problemError(403, "FORBIDDEN"), "fallback").message).toContain("quyền");
    expect(voucherProblem(problemError(400, "INVALID_INPUT"), "fallback").message).toContain("chưa hợp lệ");
  });
});
