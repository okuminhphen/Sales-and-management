import { useEffect, useMemo, useState, type ChangeEvent } from "react";
import { FaBan, FaCheck, FaEye, FaTimes } from "react-icons/fa";

import {
  AdminDialog,
  AdminFormField,
  AdminPageHeader,
  AdminToolbar,
  ConfirmDialog,
  DataTableShell,
} from "../../components/admin/AdminOperations";
import { Button, StatusBadge, type UiStatus } from "../../components/ui";
import { isShopWideRole } from "../../components/AdminShell/adminNavigation";
import { useAppDispatch, useAppSelector } from "../../store/hooks";
import { fetchBranches } from "../../store/slices/branchSlice";
import {
  approveTransferReceiptThunk,
  cancelTransferReceiptThunk,
  fetchTransferReceiptDetail,
  fetchTransferReceipts,
  rejectTransferReceiptThunk,
} from "../../store/slices/transferReceiptSlice";
import type { TransferReceiptDto, TransferReceiptStatus } from "../../types/inventory";
import "../StockOperations.scss";
import TransferLifecycleActions from "../../components/admin/TransferLifecycleActions";
import { clearSelectedReceipt } from "../../store/slices/transferReceiptSlice";

type TransferItemView = { name: string; note: string | null; productSizeId: string; quantity: number; size: string };

export const TRANSFER_STATUS_VIEW: Record<TransferReceiptStatus, { label: string; status: UiStatus }> = {
  approved: { label: "Đã duyệt", status: "info" },
  cancelled: { label: "Đã hủy", status: "neutral" },
  completed: { label: "Hoàn tất", status: "success" },
  in_transit: { label: "Đang vận chuyển", status: "warning" },
  pending: { label: "Chờ duyệt", status: "warning" },
  rejected: { label: "Từ chối", status: "danger" },
};

export const readTransferItems = (value: unknown): TransferItemView[] => {
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    if (typeof item !== "object" || item === null) return null;
    const row = item as Record<string, unknown>;
    const productSize = typeof row.productSize === "object" && row.productSize !== null ? row.productSize as Record<string, unknown> : null;
    const product = productSize && typeof productSize.product === "object" && productSize.product !== null ? productSize.product as Record<string, unknown> : null;
    const size = productSize && typeof productSize.size === "object" && productSize.size !== null ? productSize.size as Record<string, unknown> : null;
    const productSizeId = typeof row.productSizeId === "string" ? row.productSizeId : "";
    const quantity = Number(row.quantity);
    if (!productSizeId || !Number.isSafeInteger(quantity) || quantity < 1) return null;
    return { productSizeId, quantity, name: typeof product?.name === "string" ? product.name : `Biến thể #${productSizeId}`, size: typeof size?.name === "string" ? size.name : "—", note: typeof row.note === "string" ? row.note : null };
  }).filter((item): item is TransferItemView => item !== null);
};

export const normalizeTransferRejectReason = (value: string): string => value.trim();

const TransferReceiptPage = () => {
  const dispatch = useAppDispatch();
  const { receipts, loading, error, selectedReceipt } = useAppSelector((state) => state.transferReceipt);
  const { branches } = useAppSelector((state) => state.branch);
  const { adminInfo } = useAppSelector((state) => state.admin);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | TransferReceiptStatus>("all");
  const [branchFilter, setBranchFilter] = useState("all");
  const [detailOpen, setDetailOpen] = useState(false);
  const [toApprove, setToApprove] = useState<TransferReceiptDto | null>(null);
  const [toReject, setToReject] = useState<TransferReceiptDto | null>(null);
  const [toCancel, setToCancel] = useState<TransferReceiptDto | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [mutating, setMutating] = useState(false);

  useEffect(() => {
    void dispatch(fetchTransferReceipts());
    void dispatch(fetchBranches());
  }, [dispatch]);

  const filtered = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("vi");
    return receipts.filter((receipt) => {
      const matchesStatus = statusFilter === "all" || receipt.status === statusFilter;
      const matchesBranch = branchFilter === "all" || receipt.fromBranchId === branchFilter || receipt.toBranchId === branchFilter;
      const matchesSearch = !term || (receipt.code ?? receipt.id).toLocaleLowerCase("vi").includes(term);
      return matchesStatus && matchesBranch && matchesSearch;
    });
  }, [branchFilter, receipts, search, statusFilter]);

  const branchName = (id?: string | null) => id ? branches.find((branch) => branch.id === id)?.name ?? `Chi nhánh #${id}` : "—";

  const viewDetail = async (receipt: TransferReceiptDto) => {
    dispatch(clearSelectedReceipt());
    setDetailOpen(true);
    setMutationError(null);
    await dispatch(fetchTransferReceiptDetail(receipt.id));
  };

  const runMutation = async (action: "approve" | "cancel" | "reject", receipt: TransferReceiptDto, reason = "") => {
    setMutating(true);
    setMutationError(null);
    try {
      if (action === "approve") await dispatch(approveTransferReceiptThunk(receipt.id)).unwrap();
      else if (action === "cancel") await dispatch(cancelTransferReceiptThunk(receipt.id)).unwrap();
      else await dispatch(rejectTransferReceiptThunk({ id: receipt.id, reason })).unwrap();
      setToApprove(null);
      setToCancel(null);
      setToReject(null);
      setRejectReason("");
      await dispatch(fetchTransferReceipts());
      if (detailOpen) await dispatch(fetchTransferReceiptDetail(receipt.id));
    } catch (mutationFailure) {
      setMutationError(typeof mutationFailure === "string" ? mutationFailure : "Không thể xử lý phiếu chuyển kho.");
    } finally {
      setMutating(false);
    }
  };

  const canCancel = (receipt: TransferReceiptDto): boolean => receipt.status === "pending" && Boolean(receipt.createdBy && receipt.createdBy === adminInfo?.adminId);

  return (
    <section className="hs-stock-operation">
      <AdminPageHeader description="Theo dõi luồng điều chuyển giữa các chi nhánh và xử lý phiếu theo quyền được cấp." eyebrow="Vận hành kho" title="Phiếu chuyển kho" />
      {mutationError && !toReject && <div className="hs-stock-operation__error" role="alert">{mutationError}</div>}
      <AdminToolbar onClear={() => { setSearch(""); setStatusFilter("all"); setBranchFilter("all"); }} onSearchChange={setSearch} resultCount={filtered.length} searchPlaceholder="Mã phiếu" searchValue={search}>
        <AdminFormField label="Trạng thái" name="status" onChange={(event: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setStatusFilter(event.target.value as typeof statusFilter)} options={[{ label: "Tất cả trạng thái", value: "all" }, ...Object.entries(TRANSFER_STATUS_VIEW).map(([value, view]) => ({ label: view.label, value }))]} type="select" value={statusFilter} />
        <AdminFormField label="Chi nhánh" name="branch" onChange={(event) => setBranchFilter(event.target.value)} options={[{ label: "Tất cả chi nhánh", value: "all" }, ...branches.map((branch) => ({ label: branch.name, value: branch.id }))]} type="select" value={branchFilter} />
      </AdminToolbar>
      <DataTableShell caption="Danh sách phiếu chuyển kho" empty={filtered.length === 0} error={error} loading={loading && receipts.length === 0} onRetry={() => void dispatch(fetchTransferReceipts())}>
        <thead><tr><th scope="col">Phiếu</th><th scope="col">Chi nhánh gửi</th><th scope="col">Chi nhánh nhận</th><th scope="col">Trạng thái</th><th scope="col">Ngày tạo</th><th scope="col"><span className="hs-visually-hidden">Thao tác</span></th></tr></thead>
        <tbody>{filtered.map((receipt) => {
          const statusView = TRANSFER_STATUS_VIEW[receipt.status];
          return <tr key={receipt.id}><td><strong>{receipt.code ?? `#${receipt.id}`}</strong><small>{readTransferItems(receipt.items).length} dòng sản phẩm</small></td><td>{branchName(receipt.fromBranchId)}</td><td>{branchName(receipt.toBranchId)}</td><td><StatusBadge status={statusView.status}>{statusView.label}</StatusBadge></td><td>{receipt.createdAt ? new Date(receipt.createdAt).toLocaleDateString("vi-VN") : "—"}</td><td><div className="hs-stock-operation__actions"><Button aria-label={`Xem ${receipt.code ?? receipt.id}`} onClick={() => void viewDetail(receipt)} size="sm" variant="secondary"><FaEye /></Button>{receipt.status === "pending" && <><Button aria-label={`Duyệt ${receipt.code ?? receipt.id}`} onClick={() => setToApprove(receipt)} size="sm"><FaCheck /></Button><Button aria-label={`Từ chối ${receipt.code ?? receipt.id}`} onClick={() => { setToReject(receipt); setRejectReason(""); setMutationError(null); }} size="sm" variant="danger"><FaTimes /></Button></>}{canCancel(receipt) && <Button aria-label={`Hủy ${receipt.code ?? receipt.id}`} onClick={() => setToCancel(receipt)} size="sm" variant="danger"><FaBan /></Button>}</div></td></tr>;
        })}</tbody>
      </DataTableShell>

      <AdminDialog onClose={() => setDetailOpen(false)} open={detailOpen} title={selectedReceipt ? `Chi tiết ${selectedReceipt.code ?? selectedReceipt.id}` : error ? "Không tải được phiếu" : "Đang tải chi tiết phiếu"}>
        {!selectedReceipt && error && <p role="alert">{error}. Đóng hộp thoại và mở lại phiếu để thử lại.</p>}
        {selectedReceipt && adminInfo && <TransferLifecycleActions key={selectedReceipt.id} receipt={selectedReceipt} accountId={adminInfo.accountId} branchId={adminInfo.branchId ?? null} globalActor={isShopWideRole(adminInfo.role)} onChanged={async () => { await dispatch(fetchTransferReceiptDetail(selectedReceipt.id)).unwrap(); await dispatch(fetchTransferReceipts()).unwrap(); }} />}
        {selectedReceipt ? <div className="hs-stock-operation__detail"><dl><div><dt>Chi nhánh gửi</dt><dd>{branchName(selectedReceipt.fromBranchId)}</dd></div><div><dt>Chi nhánh nhận</dt><dd>{branchName(selectedReceipt.toBranchId)}</dd></div><div><dt>Trạng thái</dt><dd><StatusBadge status={TRANSFER_STATUS_VIEW[selectedReceipt.status].status}>{TRANSFER_STATUS_VIEW[selectedReceipt.status].label}</StatusBadge></dd></div></dl><ul>{readTransferItems(selectedReceipt.items).map((item) => <li key={item.productSizeId}><div><strong>{item.name} · {item.size}</strong><span>{item.note || `Biến thể #${item.productSizeId}`}</span></div><strong>{item.quantity}</strong></li>)}</ul></div> : !error && <p role="status">Đang tải dữ liệu phiếu...</p>}
      </AdminDialog>
      <ConfirmDialog confirmLabel="Duyệt phiếu" description={`Duyệt phiếu ${toApprove?.code ?? toApprove?.id ?? "đã chọn"}?`} loading={mutating} onCancel={() => setToApprove(null)} onConfirm={() => toApprove && void runMutation("approve", toApprove)} open={Boolean(toApprove)} title="Xác nhận duyệt phiếu" />
      <ConfirmDialog confirmLabel="Hủy phiếu" description={`Hủy phiếu ${toCancel?.code ?? toCancel?.id ?? "đã chọn"}? Chỉ người tạo phiếu đang chờ duyệt mới được hủy.`} loading={mutating} onCancel={() => setToCancel(null)} onConfirm={() => toCancel && void runMutation("cancel", toCancel)} open={Boolean(toCancel)} title="Xác nhận hủy phiếu" />
      <AdminDialog description="Lý do từ chối sẽ được ghi vào lịch sử vận hành." footer={<><Button data-autofocus disabled={mutating} onClick={() => setToReject(null)} variant="secondary">Hủy</Button><Button loading={mutating} onClick={() => { const reason = normalizeTransferRejectReason(rejectReason); if (!reason) { setMutationError("Vui lòng nhập lý do từ chối."); return; } if (toReject) void runMutation("reject", toReject, reason); }} variant="danger">Từ chối phiếu</Button></>} onClose={() => !mutating && setToReject(null)} open={Boolean(toReject)} title="Từ chối phiếu chuyển kho">
        <div className="hs-stock-operation__form"><AdminFormField label="Lý do từ chối" name="reason" onChange={(event) => { setRejectReason(event.target.value); setMutationError(null); }} required rows={4} type="textarea" value={rejectReason} />{mutationError && <div className="hs-stock-operation__error" role="alert">{mutationError}</div>}</div>
      </AdminDialog>
    </section>
  );
};

export default TransferReceiptPage;
