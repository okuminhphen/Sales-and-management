import { useCallback, useEffect, useMemo, useState } from "react";
import { FaTicketAlt } from "react-icons/fa";

import { AdminPageHeader, AdminToolbar, DataTableShell } from "../../components/admin/AdminOperations";
import { StatusBadge } from "../../components/ui";
import { formatV2Money } from "../../services/database-v2.contract";
import { getAllVouchers } from "../../services/voucherService";
import "./VoucherOperations.scss";

export type VoucherDto = {
  code: string;
  description: string | null;
  discount_type: "percent" | "fixed";
  discount_value: string;
  expires_at: string;
  id: string;
  max_discount_amount: string | null;
  min_order_value: string;
  quantity: number | null;
};

const isVoucher = (value: unknown): value is VoucherDto => {
  if (typeof value !== "object" || value === null) return false;
  const item = value as Record<string, unknown>;
  return typeof item.id === "string" && typeof item.code === "string"
    && (item.description === null || typeof item.description === "string")
    && (item.discount_type === "percent" || item.discount_type === "fixed")
    && typeof item.discount_value === "string" && typeof item.min_order_value === "string"
    && (item.max_discount_amount === null || typeof item.max_discount_amount === "string")
    && (item.quantity === null || (typeof item.quantity === "number" && Number.isSafeInteger(item.quantity)))
    && typeof item.expires_at === "string";
};

export const formatVoucherValue = (voucher: Pick<VoucherDto, "discount_type" | "discount_value">): string => {
  const formatted = formatV2Money(voucher.discount_value);
  if (!formatted) return "—";
  return voucher.discount_type === "percent" ? `${formatted}%` : `${formatted} ₫`;
};

const formatDateTime = (value: string): string => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("vi-VN");
};

const VoucherPage = () => {
  const [vouchers, setVouchers] = useState<VoucherDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await getAllVouchers();
      const data = response.data as { EC?: unknown; DT?: unknown };
      if (+String(data.EC) !== 0 || !Array.isArray(data.DT) || !data.DT.every(isVoucher)) throw new TypeError("Invalid voucher response");
      setVouchers(data.DT);
    } catch {
      setError("Không thể tải danh sách voucher đang hoạt động.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("vi");
    return term ? vouchers.filter((voucher) => [voucher.code, voucher.description ?? ""].some((value) => value.toLocaleLowerCase("vi").includes(term))) : vouchers;
  }, [search, vouchers]);

  return (
    <section className="hs-voucher-page">
      <AdminPageHeader description="Danh sách chỉ đọc; điều kiện và lượt dùng luôn được xác minh lại khi checkout." eyebrow="Khuyến mãi" title="Voucher hoạt động" />
      <AdminToolbar onClear={() => setSearch("")} onSearchChange={setSearch} resultCount={filtered.length} searchPlaceholder="Mã hoặc mô tả voucher" searchValue={search} />
      <DataTableShell caption="Danh sách voucher hoạt động" empty={filtered.length === 0} error={error} loading={loading} onRetry={() => void load()}>
        <thead><tr><th scope="col">Mã</th><th scope="col">Mô tả</th><th scope="col">Ưu đãi</th><th scope="col">Đơn tối thiểu</th><th scope="col">Lượt còn lại</th><th scope="col">Hết hạn</th></tr></thead>
        <tbody>{filtered.map((voucher) => {
          const minOrder = formatV2Money(voucher.min_order_value);
          const expired = new Date(voucher.expires_at).getTime() < Date.now();
          return <tr key={voucher.id}><td><div className="hs-voucher-page__code"><FaTicketAlt /><code>{voucher.code}</code></div></td><td>{voucher.description ?? "—"}</td><td><strong>{formatVoucherValue(voucher)}</strong></td><td>{minOrder ? `${minOrder} ₫` : "—"}</td><td>{voucher.quantity ?? "Không giới hạn"}</td><td><StatusBadge status={expired ? "danger" : "success"}>{expired ? "Đã hết hạn" : formatDateTime(voucher.expires_at)}</StatusBadge></td></tr>;
        })}</tbody>
      </DataTableShell>
    </section>
  );
};

export default VoucherPage;
