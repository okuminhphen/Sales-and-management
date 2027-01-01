import { useCallback, useEffect, useRef, useState } from "react";
import { FaPlus } from "react-icons/fa";

import {
  AdminFormField,
  AdminPageHeader,
  AdminToolbar,
  ConfirmDialog,
} from "../../components/admin/AdminOperations";
import { Button } from "../../components/ui";
import {
  createVoucher,
  listVouchers,
  updateVoucher,
  updateVoucherStatus,
  voucherProblem,
  type Voucher,
  type VoucherInput,
  type VoucherPagination,
  type VoucherState,
  type VoucherUpdateInput,
} from "../../services/voucherService";
import { VOUCHER_STATE_FILTER_OPTIONS } from "./voucherDisplay";
import { VoucherFormDialog, type VoucherFormSubmitResult } from "./VoucherFormDialog";
import { VoucherTable } from "./VoucherTable";
import "./VoucherOperations.scss";

const PAGE_LIMIT = 20;
const EMPTY_PAGINATION: VoucherPagination = { page: 1, limit: PAGE_LIMIT, total: 0, totalPages: 0 };

const VoucherPage = () => {
  const [vouchers, setVouchers] = useState<Voucher[]>([]);
  const [pagination, setPagination] = useState<VoucherPagination>(EMPTY_PAGINATION);
  const [page, setPage] = useState(1);
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  const [stateFilter, setStateFilter] = useState<VoucherState | "">("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pageAlert, setPageAlert] = useState<string | null>(null);
  const [pageNotice, setPageNotice] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Voucher | null>(null);
  const [saving, setSaving] = useState(false);
  const [toPause, setToPause] = useState<Voucher | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const mutationBusy = useRef(false);
  const latestRequest = useRef(0);

  const load = useCallback(async (signal?: AbortSignal) => {
    const requestId = ++latestRequest.current;
    setLoading(true);
    setError(null);
    try {
      const data = await listVouchers({ page, limit: PAGE_LIMIT, q: search, state: stateFilter }, signal);
      if (signal?.aborted || requestId !== latestRequest.current) return;
      setVouchers(data.vouchers);
      setPagination(data.pagination);
    } catch (loadError) {
      if (signal?.aborted || requestId !== latestRequest.current) return;
      setError(voucherProblem(loadError, "Không thể tải danh sách mã giảm giá.").message);
    } finally {
      if (!signal?.aborted && requestId === latestRequest.current) setLoading(false);
    }
  }, [page, search, stateFilter]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  useEffect(() => {
    const trimmed = typed.trim();
    if (trimmed === search) return;
    const timer = window.setTimeout(() => { setSearch(trimmed); setPage(1); }, 300);
    return () => window.clearTimeout(timer);
  }, [typed, search]);

  const openCreate = () => {
    if (mutationBusy.current) return;
    setPageAlert(null); setPageNotice(null);
    setEditing(null); setFormOpen(true);
  };

  const openEdit = (voucher: Voucher) => {
    if (mutationBusy.current) return;
    setPageAlert(null); setPageNotice(null);
    setEditing(voucher); setFormOpen(true);
  };

  const handleSaveCreate = async (payload: VoucherInput): Promise<VoucherFormSubmitResult> => {
    if (mutationBusy.current) return { ok: false };
    mutationBusy.current = true; setSaving(true);
    try {
      const created = await createVoucher(payload);
      setFormOpen(false); setPageAlert(null);
      setPageNotice(`Đã tạo mã giảm giá ${created.code}.`);
      const needsReset = page !== 1 || search !== "" || stateFilter !== "";
      setTyped(""); setSearch(""); setStateFilter(""); setPage(1);
      if (!needsReset) await load();
      return { ok: true };
    } catch (saveError) {
      const problem = voucherProblem(saveError, "Không thể tạo mã giảm giá. Vui lòng kiểm tra lại thông tin.");
      if (problem.code === "VOUCHER_CODE_EXISTS") return { ok: false, fieldError: { field: "code", message: problem.message } };
      return { ok: false, formError: problem.message };
    } finally {
      mutationBusy.current = false; setSaving(false);
    }
  };

  const handleSaveEdit = async (voucher: Voucher, payload: VoucherUpdateInput): Promise<VoucherFormSubmitResult> => {
    if (mutationBusy.current) return { ok: false };
    mutationBusy.current = true; setSaving(true);
    try {
      const updated = await updateVoucher(voucher.id, payload);
      setFormOpen(false); setPageAlert(null);
      setPageNotice(`Đã cập nhật mã giảm giá ${updated.code}.`);
      await load();
      return { ok: true };
    } catch (saveError) {
      const problem = voucherProblem(saveError, "Không thể lưu thay đổi mã giảm giá.");
      if (problem.code === "VOUCHER_LIMIT_BELOW_USED") return { ok: false, fieldError: { field: "usageLimit", message: problem.message } };
      if (problem.code === "VOUCHER_CHANGED" || problem.status === 404) {
        setFormOpen(false); setPageNotice(null); setPageAlert(problem.message);
        await load();
        return { ok: true };
      }
      return { ok: false, formError: problem.message };
    } finally {
      mutationBusy.current = false; setSaving(false);
    }
  };

  const toggleStatus = async (voucher: Voucher, nextStatus: "active" | "inactive") => {
    if (mutationBusy.current) return;
    mutationBusy.current = true; setTogglingId(voucher.id);
    setPageAlert(null); setPageNotice(null);
    try {
      await updateVoucherStatus(voucher.id, { status: nextStatus, updatedAt: voucher.updatedAt });
      setToPause((current) => (current?.id === voucher.id ? null : current));
      setPageNotice(nextStatus === "inactive" ? `Đã tạm dừng mã ${voucher.code}.` : `Đã bật lại mã ${voucher.code}.`);
      await load();
    } catch (toggleError) {
      const problem = voucherProblem(toggleError, "Không thể cập nhật trạng thái mã giảm giá.");
      setToPause((current) => (current?.id === voucher.id ? null : current));
      setPageAlert(problem.message);
      if (problem.code === "VOUCHER_CHANGED" || problem.status === 404) await load();
    } finally {
      mutationBusy.current = false; setTogglingId(null);
    }
  };

  return (
    <section className="hs-voucher-page">
      <AdminPageHeader
        action={<Button onClick={openCreate}><FaPlus aria-hidden="true" /> Tạo mã</Button>}
        description="Tạo, chỉnh sửa và tạm dừng hoặc bật lại mã giảm giá áp dụng khi khách đặt hàng."
        eyebrow="Khuyến mãi"
        title="Mã giảm giá"
      />
      {pageAlert && <div className="hs-voucher-page__alert" role="alert">{pageAlert}</div>}
      {pageNotice && <div className="hs-voucher-page__notice" role="status">{pageNotice}</div>}

      <AdminToolbar
        onClear={() => { setTyped(""); setSearch(""); setStateFilter(""); setPage(1); }}
        onSearchChange={setTyped}
        resultCount={pagination.total}
        searchPlaceholder="Tìm theo mã hoặc mô tả"
        searchValue={typed}
      >
        <AdminFormField
          label="Trạng thái" name="state"
          onChange={(event) => { setStateFilter(event.target.value as VoucherState | ""); setPage(1); }}
          options={VOUCHER_STATE_FILTER_OPTIONS} type="select" value={stateFilter}
        />
      </AdminToolbar>

      <VoucherTable
        error={error} hasFilter={Boolean(search || stateFilter)} loading={loading}
        onCreate={openCreate} onEdit={openEdit} onPageChange={setPage}
        onPause={(voucher) => { if (!mutationBusy.current) setToPause(voucher); }}
        onResume={(voucher) => void toggleStatus(voucher, "active")}
        onRetry={() => void load()} page={page} pagination={pagination} togglingId={togglingId} vouchers={vouchers}
      />

      <VoucherFormDialog
        onClose={() => !saving && setFormOpen(false)}
        onSubmitCreate={handleSaveCreate} onSubmitEdit={handleSaveEdit}
        open={formOpen} saving={saving} voucher={editing}
      />

      <ConfirmDialog
        confirmLabel="Tạm dừng mã"
        description={`Tạm dừng mã ${toPause?.code ?? ""}? Khách sẽ không áp dụng được mã này cho đơn mới; các đơn đã đặt trước đó vẫn giữ ưu đãi.`}
        loading={Boolean(toPause && togglingId === toPause.id)}
        onCancel={() => !togglingId && setToPause(null)}
        onConfirm={() => { if (toPause) void toggleStatus(toPause, "inactive"); }}
        open={Boolean(toPause)}
        title="Tạm dừng mã giảm giá"
      />
    </section>
  );
};

export default VoucherPage;
