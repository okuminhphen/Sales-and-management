import type { UiStatus } from "../../components/ui";
import { formatV2Money } from "../../services/database-v2.contract";
import type { Voucher, VoucherState } from "../../services/voucherService";
import { decimalToInput, groupDigits, parseWholeVnd } from "./voucherFormData";

export const VOUCHER_STATE_VIEW: Record<VoucherState, { label: string; status: UiStatus }> = {
  scheduled: { label: "Sắp chạy", status: "info" },
  running: { label: "Đang chạy", status: "success" },
  paused: { label: "Tạm dừng", status: "warning" },
  used_up: { label: "Hết lượt", status: "danger" },
  ended: { label: "Đã kết thúc", status: "neutral" },
};

export const VOUCHER_STATE_FILTER_OPTIONS = [
  { value: "", label: "Tất cả trạng thái" },
  ...(Object.entries(VOUCHER_STATE_VIEW) as [VoucherState, { label: string }][]).map(([value, { label }]) => ({
    value,
    label,
  })),
];

const moneyLabel = (stored: string): string => {
  const formatted = formatV2Money(stored);
  if (formatted) return `${formatted} ₫`;
  const parsed = parseWholeVnd(decimalToInput(stored));
  return parsed ? `${groupDigits(parsed)} ₫` : "—";
};

export const formatVoucherDiscount = (
  voucher: Pick<Voucher, "discountType" | "discountValue" | "maxDiscountAmount">,
) => {
  if (voucher.discountType === "percent") {
    const value = formatV2Money(voucher.discountValue) ?? decimalToInput(voucher.discountValue);
    return {
      main: value ? `${value}%` : "—",
      sub: voucher.maxDiscountAmount ? `Tối đa ${moneyLabel(voucher.maxDiscountAmount)}` : undefined,
    };
  }
  return { main: moneyLabel(voucher.discountValue) };
};

export const formatVoucherCondition = (voucher: Pick<Voucher, "minOrderAmount" | "perCustomerLimit">) => {
  const minPlain = parseWholeVnd(decimalToInput(voucher.minOrderAmount));
  return {
    main: minPlain && minPlain !== "0" ? `Đơn từ ${moneyLabel(voucher.minOrderAmount)}` : "Mọi đơn hàng",
    sub: voucher.perCustomerLimit !== null ? `Mỗi khách tối đa ${voucher.perCustomerLimit} lượt` : undefined,
  };
};

export const formatVoucherUsage = (voucher: Pick<Voucher, "usedCount" | "usageLimit">): string =>
  voucher.usageLimit === null ? `${voucher.usedCount} / Không giới hạn` : `${voucher.usedCount} / ${voucher.usageLimit}`;
