import { FaTicketAlt } from "react-icons/fa";

import { DataTableShell } from "../../components/admin/AdminOperations";
import { Button, StatusBadge } from "../../components/ui";
import type { Voucher, VoucherPagination } from "../../services/voucherService";
import { vietnamDateTime } from "../../utils/vietnamDay";
import {
  formatVoucherCondition,
  formatVoucherDiscount,
  formatVoucherUsage,
  VOUCHER_STATE_VIEW,
} from "./voucherDisplay";

export type VoucherTableProps = {
  vouchers: Voucher[];
  pagination: VoucherPagination;
  page: number;
  loading: boolean;
  error: string | null;
  hasFilter: boolean;
  togglingId: string | null;
  onCreate: () => void;
  onRetry: () => void;
  onEdit: (voucher: Voucher) => void;
  onPause: (voucher: Voucher) => void;
  onResume: (voucher: Voucher) => void;
  onPageChange: (nextPage: number) => void;
};

export function VoucherTable({
  vouchers,
  pagination,
  page,
  loading,
  error,
  hasFilter,
  togglingId,
  onCreate,
  onRetry,
  onEdit,
  onPause,
  onResume,
  onPageChange,
}: VoucherTableProps) {
  const totalPages = Math.max(1, pagination.totalPages);

  return (
    <>
      <DataTableShell
        caption="Danh sách mã giảm giá"
        empty={vouchers.length === 0}
        emptyAction={!hasFilter ? <Button onClick={onCreate}>Tạo mã đầu tiên</Button> : undefined}
        emptyMessage={hasFilter ? "Không có mã giảm giá nào khớp bộ lọc hiện tại." : "Tạo mã giảm giá đầu tiên để khuyến khích khách đặt hàng."}
        emptyTitle={hasFilter ? "Không có kết quả" : "Chưa có mã giảm giá nào"}
        error={error}
        loading={loading}
        onRetry={onRetry}
      >
        <thead>
          <tr>
            <th scope="col">Mã</th>
            <th scope="col">Ưu đãi</th>
            <th scope="col">Điều kiện</th>
            <th scope="col">Đã dùng / Giới hạn</th>
            <th scope="col">Thời gian</th>
            <th scope="col">Trạng thái</th>
            <th scope="col"><span className="hs-visually-hidden">Thao tác</span></th>
          </tr>
        </thead>
        <tbody>
          {vouchers.map((voucher) => {
            const discount = formatVoucherDiscount(voucher);
            const condition = formatVoucherCondition(voucher);
            const stateView = VOUCHER_STATE_VIEW[voucher.state];
            const isToggling = togglingId === voucher.id;
            return (
              <tr key={voucher.id}>
                <td data-label="Mã">
                  <div className="hs-voucher-page__code">
                    <FaTicketAlt aria-hidden="true" />
                    <code>{voucher.code}</code>
                  </div>
                  {voucher.description && <small className="hs-voucher-page__sub">{voucher.description}</small>}
                </td>
                <td data-label="Ưu đãi">
                  <strong>{discount.main}</strong>
                  {discount.sub && <small className="hs-voucher-page__sub">{discount.sub}</small>}
                </td>
                <td data-label="Điều kiện">
                  <span>{condition.main}</span>
                  {condition.sub && <small className="hs-voucher-page__sub">{condition.sub}</small>}
                </td>
                <td data-label="Đã dùng / Giới hạn">{formatVoucherUsage(voucher)}</td>
                <td data-label="Thời gian">
                  <span>Từ {vietnamDateTime(voucher.startsAt, "short")}</span>
                  <small className="hs-voucher-page__sub">Đến {vietnamDateTime(voucher.endsAt, "short")}</small>
                </td>
                <td data-label="Trạng thái">
                  <StatusBadge status={stateView.status}>{stateView.label}</StatusBadge>
                </td>
                <td>
                  <div className="hs-voucher-page__actions">
                    <Button aria-label={`Sửa mã ${voucher.code}`} onClick={() => onEdit(voucher)} size="sm" variant="secondary">
                      Sửa
                    </Button>
                    {voucher.status === "active" ? (
                      <Button aria-label={`Tạm dừng mã ${voucher.code}`} disabled={Boolean(togglingId)} onClick={() => onPause(voucher)} size="sm" variant="danger">
                        Tạm dừng
                      </Button>
                    ) : (
                      <Button aria-label={`Bật lại mã ${voucher.code}`} disabled={Boolean(togglingId) && !isToggling} loading={isToggling} onClick={() => onResume(voucher)} size="sm" variant="secondary">
                        Bật lại
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </DataTableShell>

      {!loading && !error && (pagination.totalPages > 1 || page > 1) && (
        <nav aria-label="Trang danh sách mã giảm giá" className="hs-voucher-page__pages">
          <Button disabled={page <= 1} onClick={() => onPageChange(Math.max(1, page - 1))} variant="secondary">
            Trang trước
          </Button>
          <span>Trang {page} / {totalPages}</span>
          <Button disabled={page >= totalPages} onClick={() => onPageChange(page + 1)} variant="secondary">
            Trang sau
          </Button>
        </nav>
      )}
    </>
  );
}
