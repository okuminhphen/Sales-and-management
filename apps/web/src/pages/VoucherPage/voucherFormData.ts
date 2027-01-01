import type {
  Voucher,
  VoucherDiscountType,
  VoucherInput,
  VoucherUpdateInput,
} from "../../services/voucherService";
import { addDays, utcIsoToVietnamDateTimeInput, vietnamDateTimeToUtcIso, vietnamToday } from "../../utils/vietnamDay";

export type VoucherFormState = {
  code: string;
  description: string;
  discountType: VoucherDiscountType;
  discountValue: string;
  minOrderAmount: string;
  maxDiscountAmount: string;
  usageLimit: string;
  perCustomerLimit: string;
  startsAt: string;
  endsAt: string;
};

export type VoucherFieldName = keyof VoucherFormState;
export type VoucherFieldErrors = Partial<Record<VoucherFieldName, string>>;

export const VOUCHER_FIELD_ORDER: readonly VoucherFieldName[] = [
  "code",
  "description",
  "discountType",
  "discountValue",
  "minOrderAmount",
  "maxDiscountAmount",
  "usageLimit",
  "perCustomerLimit",
  "startsAt",
  "endsAt",
];

export const EMPTY_VOUCHER_FORM: VoucherFormState = {
  code: "",
  description: "",
  discountType: "percent",
  discountValue: "",
  minOrderAmount: "0",
  maxDiscountAmount: "",
  usageLimit: "",
  perCustomerLimit: "",
  startsAt: "",
  endsAt: "",
};

export const defaultVoucherWindow = (now = new Date()): { startsAt: string; endsAt: string } => ({
  startsAt: utcIsoToVietnamDateTimeInput(now.toISOString()),
  endsAt: `${addDays(vietnamToday(now), 30)}T23:59`,
});

export const createEmptyVoucherForm = (now = new Date()): VoucherFormState => ({
  ...EMPTY_VOUCHER_FORM,
  ...defaultVoucherWindow(now),
});

export const VOUCHER_DISCOUNT_TYPE_OPTIONS = [
  { value: "percent", label: "Theo phần trăm (%)" },
  { value: "fixed", label: "Theo số tiền (₫)" },
] as const;

const CODE_PATTERN = /^[A-Z0-9_-]{3,50}$/;
const THOUSAND_GROUPED_INT = /^[1-9]\d{0,2}(?:\.\d{3})+$/;

export const groupDigits = (digits: string): string => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
export const normalizeVoucherCode = (value: string): string => value.toUpperCase();

export const decimalToInput = (stored: string | null): string => {
  if (stored === null) return "";
  const [whole, fraction = ""] = stored.split(".");
  const significant = fraction.replace(/0+$/, "");
  return significant ? `${whole}.${significant}` : whole;
};

export const voucherToForm = (voucher: Voucher): VoucherFormState => ({
  code: voucher.code,
  description: voucher.description ?? "",
  discountType: voucher.discountType,
  discountValue: decimalToInput(voucher.discountValue),
  minOrderAmount: decimalToInput(voucher.minOrderAmount),
  maxDiscountAmount: voucher.discountType === "percent" ? decimalToInput(voucher.maxDiscountAmount) : "",
  usageLimit: voucher.usageLimit === null ? "" : String(voucher.usageLimit),
  perCustomerLimit: voucher.perCustomerLimit === null ? "" : String(voucher.perCustomerLimit),
  startsAt: utcIsoToVietnamDateTimeInput(voucher.startsAt),
  endsAt: utcIsoToVietnamDateTimeInput(voucher.endsAt),
});

export const parseWholeVnd = (raw: string): string | null => {
  const compact = raw.trim().replace(/\s/g, "");
  if (!compact) return null;
  const plain = THOUSAND_GROUPED_INT.test(compact) ? compact.replaceAll(".", "") : compact;
  if (!/^\d{1,15}$/.test(plain)) return null;
  return plain.replace(/^0+(?=\d)/, "");
};

export const parsePercentInt = (raw: string): string | null => {
  const compact = raw.trim();
  if (!/^\d+$/.test(compact)) return null;
  const value = Number(compact);
  return Number.isSafeInteger(value) && value >= 1 && value <= 100 ? String(value) : null;
};

const parseOptionalPositiveInt = (raw: string): number | null | "invalid" => {
  const compact = raw.trim();
  if (!compact) return null;
  if (!/^\d+$/.test(compact)) return "invalid";
  const value = Number(compact);
  return Number.isSafeInteger(value) && value >= 1 ? value : "invalid";
};

export type VoucherValidationResult =
  | { ok: false; errors: VoucherFieldErrors }
  | { ok: true; mode: "create"; payload: VoucherInput }
  | { ok: true; mode: "edit"; payload: Omit<VoucherInput, "code"> };

export const validateVoucherForm = (
  form: VoucherFormState,
  mode: "create" | "edit",
): VoucherValidationResult => {
  const errors: VoucherFieldErrors = {};
  const code = normalizeVoucherCode(form.code.trim());
  if (mode === "create") {
    if (!code) errors.code = "Vui lòng nhập mã giảm giá.";
    else if (code.length < 3 || code.length > 50) errors.code = "Mã giảm giá phải từ 3 đến 50 ký tự.";
    else if (!CODE_PATTERN.test(code)) errors.code = "Mã chỉ gồm chữ hoa A-Z, số 0-9, gạch dưới (_) và gạch ngang (-).";
  }

  let discountValue = "";
  if (form.discountType === "percent") {
    const parsed = parsePercentInt(form.discountValue);
    if (!form.discountValue.trim()) errors.discountValue = "Vui lòng nhập phần trăm giảm.";
    else if (!parsed) errors.discountValue = "Phần trăm giảm phải là số nguyên từ 1 đến 100.";
    else discountValue = parsed;
  } else {
    const parsed = parseWholeVnd(form.discountValue);
    if (!form.discountValue.trim()) errors.discountValue = "Vui lòng nhập số tiền giảm.";
    else if (!parsed || parsed === "0") errors.discountValue = "Số tiền giảm phải là số nguyên đồng lớn hơn 0.";
    else discountValue = parsed;
  }

  let maxDiscountAmount: string | null = null;
  if (form.discountType === "percent" && form.maxDiscountAmount.trim()) {
    const parsedMax = parseWholeVnd(form.maxDiscountAmount);
    if (!parsedMax || parsedMax === "0") errors.maxDiscountAmount = "Giảm tối đa phải là số nguyên đồng lớn hơn 0.";
    else maxDiscountAmount = parsedMax;
  }

  let minOrderAmount = "0";
  if (form.minOrderAmount.trim()) {
    const parsedMin = parseWholeVnd(form.minOrderAmount);
    if (parsedMin === null) errors.minOrderAmount = "Đơn tối thiểu phải là số nguyên đồng không âm.";
    else minOrderAmount = parsedMin;
  }

  const usageLimit = parseOptionalPositiveInt(form.usageLimit);
  if (usageLimit === "invalid") errors.usageLimit = "Giới hạn tổng lượt dùng phải là số nguyên lớn hơn 0.";

  const perCustomerLimit = parseOptionalPositiveInt(form.perCustomerLimit);
  if (perCustomerLimit === "invalid") errors.perCustomerLimit = "Giới hạn mỗi khách phải là số nguyên lớn hơn 0.";

  const startsAt = vietnamDateTimeToUtcIso(form.startsAt);
  if (!startsAt) errors.startsAt = "Vui lòng nhập thời gian bắt đầu hợp lệ theo giờ Việt Nam.";

  const endsAt = vietnamDateTimeToUtcIso(form.endsAt);
  if (!endsAt) errors.endsAt = "Vui lòng nhập thời gian kết thúc hợp lệ theo giờ Việt Nam.";
  else if (startsAt && Date.parse(endsAt) <= Date.parse(startsAt)) {
    errors.endsAt = "Thời gian kết thúc phải sau thời gian bắt đầu.";
  }

  if (Object.keys(errors).length > 0 || !startsAt || !endsAt || usageLimit === "invalid" || perCustomerLimit === "invalid") {
    return { ok: false, errors };
  }

  const shared: Omit<VoucherInput, "code"> = {
    description: form.description.trim() || null,
    discountType: form.discountType,
    discountValue,
    minOrderAmount,
    maxDiscountAmount,
    usageLimit,
    perCustomerLimit,
    startsAt,
    endsAt,
  };
  return mode === "create"
    ? { ok: true, mode: "create", payload: { code, ...shared } }
    : { ok: true, mode: "edit", payload: shared };
};

export const buildVoucherUpdateInput = (
  payload: Omit<VoucherInput, "code">,
  updatedAt: string,
): VoucherUpdateInput => ({ ...payload, updatedAt });

export const summarizeVoucherForm = (form: VoucherFormState): string => {
  const parts: string[] = [];
  if (form.discountType === "percent") {
    const percent = parsePercentInt(form.discountValue);
    if (!percent) return "Nhập mức giảm để xem tóm tắt ưu đãi.";
    parts.push(`Giảm ${percent}%`);
    if (form.maxDiscountAmount.trim()) {
      const max = parseWholeVnd(form.maxDiscountAmount);
      if (max && max !== "0") parts.push(`tối đa ${groupDigits(max)} ₫`);
    }
  } else {
    const amount = parseWholeVnd(form.discountValue);
    if (!amount || amount === "0") return "Nhập mức giảm để xem tóm tắt ưu đãi.";
    parts.push(`Giảm ${groupDigits(amount)} ₫`);
  }
  const min = form.minOrderAmount.trim() ? parseWholeVnd(form.minOrderAmount) : "0";
  if (min && min !== "0") parts.push(`cho đơn từ ${groupDigits(min)} ₫`);
  else if (min === "0") parts.push("cho mọi đơn hàng");
  return parts.join(", ");
};
