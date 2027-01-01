import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { FaEye, FaPen, FaPlus, FaTrash } from "react-icons/fa";

import type { AdminTab } from "../../components/AdminShell/adminNavigation";
import {
  AdminDialog,
  AdminFormField,
  AdminPageHeader,
  AdminToolbar,
  ConfirmDialog,
  DataTableShell,
} from "../../components/admin/AdminOperations";
import { Button, StatusBadge, type UiStatus } from "../../components/ui";
import { useAppDispatch, useAppSelector } from "../../store/hooks";
import { fetchBranches } from "../../store/slices/branchSlice";
import { fetchInventoryByBranch } from "../../store/slices/inventorySlice";
import {
  deleteStockRequestThunk,
  fetchMyStockRequests,
  updateStockRequestInfoThunk,
} from "../../store/slices/stockRequestSlice";
import type {
  StockRequestDto,
  StockRequestStatus,
  UpdateStockRequestInput,
} from "../../types/inventory";
import { mapInventoryVariants } from "../StockRequestCreatePage/StockRequestCreatePage";
import { hasUncertainStockRequest, resolveStockRequestAttempt } from "../../services/stockRequestRecovery";
import { readSkuName } from "../../utils/choices";
import "../StockOperations.scss";

type StockRequestPageProps = { setActiveTab: (tab: AdminTab) => void };
type RequestItemView = { name: string; note: string | null; productVariantId: string; quantity: number };
type EditableRequestItem = { note: string; productVariantId: string; quantity: string };
type RequestHistoryView = { action: string; createdAt: string | null; note: string | null };

const EMPTY_ITEM: EditableRequestItem = { note: "", productVariantId: "", quantity: "1" };

export const STOCK_REQUEST_STATUS: Record<StockRequestStatus, { label: string; status: UiStatus }> = {
  approved: { label: "Đã duyệt", status: "success" },
  cancelled: { label: "Đã hủy", status: "neutral" },
  fulfilled: { label: "Đã đáp ứng", status: "success" },
  pending: { label: "Chờ duyệt", status: "warning" },
  rejected: { label: "Từ chối", status: "danger" },
};

export const readRequestItems = (value: unknown): RequestItemView[] => {
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    if (typeof item !== "object" || item === null) return null;
    const row = item as Record<string, unknown>;
    const productVariantId = typeof row.productVariantId === "string" ? row.productVariantId : "";
    const quantity = Number(row.quantity);
    if (!productVariantId || !Number.isSafeInteger(quantity) || quantity < 1) return null;
    return { productVariantId, quantity, name: readSkuName(row, productVariantId), note: typeof row.note === "string" ? row.note : null };
  }).filter((item): item is RequestItemView => item !== null);
};

export const readRequestHistories = (value: unknown): RequestHistoryView[] => {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (typeof item !== "object" || item === null) return [];
    const row = item as Record<string, unknown>;
    if (typeof row.action !== "string" || !row.action) return [];
    return [{
      action: row.action,
      createdAt: typeof row.createdAt === "string" ? row.createdAt : null,
      note: typeof row.note === "string" ? row.note : null,
    }];
  });
};

export const buildStockRequestUpdatePayload = (
  toBranchId: string,
  items: readonly EditableRequestItem[],
): UpdateStockRequestInput => ({
  toBranchId,
  items: items
    .filter((item) => item.productVariantId && Number.isSafeInteger(Number(item.quantity)) && Number(item.quantity) > 0)
    .map((item) => ({
      productVariantId: item.productVariantId,
      quantity: Number(item.quantity),
      note: item.note.trim() || null,
    })),
});

const formatDate = (value?: string | null): string => {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("vi-VN");
};

export const StockRequestRecoveryPanel = ({ branchId }: { branchId: string }) => {
  const dispatch = useAppDispatch();
  const [uncertain, setUncertain] = useState(() => hasUncertainStockRequest(branchId));
  const [checking, setChecking] = useState(false);
  const [checked, setChecked] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const refresh = async () => {
    if (checking) return;
    setChecking(true); setChecked(false); setError("");
    try { await dispatch(fetchMyStockRequests(branchId)).unwrap(); setChecked(true); }
    catch { setError("Không thể tải danh sách để đối chiếu. Hãy thử lại."); }
    finally { setChecking(false); }
  };
  if (!uncertain) return null;
  return <div className="hs-stock-operation__error" role="status">
    <p>Lần gửi trước chưa rõ kết quả. Hãy tải lại, bỏ bộ lọc và đối chiếu mã, thời gian, tuyến kho và các dòng hàng. Nếu đã có yêu cầu, tiếp tục xử lý yêu cầu đó.</p>
    <Button loading={checking} onClick={() => void refresh()} variant="secondary">Tải lại để đối chiếu</Button>
    {error && <p role="alert">{error}</p>}
    {checked && <Button onClick={() => setConfirming(true)} variant="secondary">Mở khóa tạo mới</Button>}
    <ConfirmDialog open={confirming} title="Xác nhận đã đối chiếu" description="Chỉ mở khóa sau khi đã đối chiếu với máy chủ và xác nhận lệnh cũ không còn đang xử lý. Mở khóa không hủy lệnh cũ và không tự gửi yêu cầu mới." confirmLabel="Đã đối chiếu, mở khóa" onCancel={() => setConfirming(false)} onConfirm={() => {
      resolveStockRequestAttempt(branchId); setConfirming(false); setUncertain(false);
    }} />
  </div>;
};

const StockRequestPage = ({ setActiveTab }: StockRequestPageProps) => {
  const dispatch = useAppDispatch();
  const { requests, loading, error } = useAppSelector((state) => state.stockRequest);
  const { branches } = useAppSelector((state) => state.branch);
  const inventoryItems = useAppSelector((state) => state.inventory.items);
  const { adminInfo } = useAppSelector((state) => state.admin);
  const branchId = adminInfo?.branchId ?? null;
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | StockRequestStatus>("all");
  const [detail, setDetail] = useState<StockRequestDto | null>(null);
  const [toDelete, setToDelete] = useState<StockRequestDto | null>(null);
  const [toEdit, setToEdit] = useState<StockRequestDto | null>(null);
  const [editBranchId, setEditBranchId] = useState("");
  const [editItems, setEditItems] = useState<(EditableRequestItem & { rowId: string })[]>([]);
  const [deleting, setDeleting] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const mutationBusy = useRef(false);

  useEffect(() => {
    void dispatch(fetchBranches());
    if (branchId) {
      void dispatch(fetchMyStockRequests(branchId));
      void dispatch(fetchInventoryByBranch(branchId));
    }
  }, [branchId, dispatch]);

  const filtered = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("vi");
    return requests.filter((request) =>
      (filter === "all" || request.status === filter)
      && (!term || request.code.toLocaleLowerCase("vi").includes(term)));
  }, [filter, requests, search]);

  const centralBranches = useMemo(
    () => branches.filter((branch) => branch.type === "central" && branch.id !== branchId),
    [branchId, branches],
  );
  const variants = useMemo(() => mapInventoryVariants(inventoryItems), [inventoryItems]);
  const branchName = (id: string) => branches.find((branch) => branch.id === id)?.name ?? `Chi nhánh #${id}`;
  const editable = toEdit !== null && !loading && !error && requests.some(request => request.id === toEdit.id && request.status === "pending");

  const openEdit = (request: StockRequestDto) => {
    const existingItems = readRequestItems(request.items);
    setToEdit(request);
    setEditBranchId(request.toBranchId);
    setEditItems(existingItems.length > 0
      ? existingItems.map((item) => ({ ...item, rowId: crypto.randomUUID(), quantity: String(item.quantity), note: item.note ?? "" }))
      : [{ ...EMPTY_ITEM, rowId: crypto.randomUUID() }]);
    setMutationError(null);
  };

  const closeEdit = () => {
    if (updating) return;
    setToEdit(null);
    setMutationError(null);
  };

  const updateEditItem = (index: number, field: keyof EditableRequestItem, value: string) => {
    setEditItems((current) => current.map((item, itemIndex) =>
      itemIndex === index ? { ...item, [field]: value } : item));
    setMutationError(null);
  };

  const submitEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!toEdit || !branchId || !editable || mutationBusy.current) return;
    if (!centralBranches.some((branch) => branch.id === editBranchId)) {
      setMutationError("Vui lòng chọn một kho tổng hợp lệ.");
      return;
    }
    const payload = buildStockRequestUpdatePayload(editBranchId, editItems);
    if (payload.items.length === 0 || payload.items.length !== editItems.length) {
      setMutationError("Mỗi dòng cần có sản phẩm và số lượng nguyên lớn hơn 0.");
      return;
    }
    if (new Set(payload.items.map((item) => item.productVariantId)).size !== payload.items.length) {
      setMutationError("Không thể thêm trùng một biến thể sản phẩm.");
      return;
    }
    mutationBusy.current = true; setUpdating(true);
    setMutationError(null);
    try {
      await dispatch(updateStockRequestInfoThunk({ id: toEdit.id, data: payload })).unwrap();
      setToEdit(current => current?.id === toEdit.id ? null : current);
      // A failed read must not turn an acknowledged write back into a retryable mutation.
      void dispatch(fetchMyStockRequests(branchId));
    } catch (updateError) {
      setMutationError(typeof updateError === "string" ? updateError : "Không thể cập nhật yêu cầu tồn kho.");
      void dispatch(fetchMyStockRequests(branchId));
    } finally {
      mutationBusy.current = false;
      setUpdating(false);
    }
  };

  const remove = async () => {
    if (!toDelete || mutationBusy.current) return;
    mutationBusy.current = true; setDeleting(true);
    setMutationError(null);
    try {
      await dispatch(deleteStockRequestThunk(toDelete.id)).unwrap();
      setToDelete(current => current?.id === toDelete.id ? null : current);
    } catch (deleteError) {
      setMutationError(typeof deleteError === "string" ? deleteError : "Không thể xóa yêu cầu tồn kho.");
      setToDelete(current => current?.id === toDelete.id ? null : current);
      if (branchId) void dispatch(fetchMyStockRequests(branchId));
    } finally {
      mutationBusy.current = false;
      setDeleting(false);
    }
  };

  return (
    <section className="hs-stock-operation">
      <AdminPageHeader action={<Button disabled={!branchId} onClick={() => setActiveTab("stock-request-create")}><FaPlus /> Tạo yêu cầu</Button>} description="Theo dõi các yêu cầu bổ sung tồn kho do chi nhánh của bạn tạo." eyebrow="Vận hành kho" title="Yêu cầu tồn kho" />
      {!branchId && <div className="hs-stock-operation__error" role="alert">Tài khoản hiện tại không có phạm vi chi nhánh.</div>}
      {branchId && <StockRequestRecoveryPanel branchId={branchId} key={branchId} />}
      {mutationError && !toEdit && <div className="hs-stock-operation__error" role="alert">{mutationError}</div>}
      <AdminToolbar onClear={() => { setSearch(""); setFilter("all"); }} onSearchChange={setSearch} resultCount={filtered.length} searchPlaceholder="Mã yêu cầu" searchValue={search}>
        <AdminFormField label="Trạng thái" name="status" onChange={(event: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setFilter(event.target.value as typeof filter)} options={[{ label: "Tất cả trạng thái", value: "all" }, ...Object.entries(STOCK_REQUEST_STATUS).map(([value, view]) => ({ label: view.label, value }))]} type="select" value={filter} />
      </AdminToolbar>
      <DataTableShell caption="Danh sách yêu cầu tồn kho" empty={filtered.length === 0} error={error} loading={loading} onRetry={() => branchId && void dispatch(fetchMyStockRequests(branchId))}>
        <thead><tr><th scope="col">Yêu cầu</th><th scope="col">Tuyến kho</th><th scope="col">Sản phẩm</th><th scope="col">Trạng thái</th><th scope="col"><span className="hs-visually-hidden">Thao tác</span></th></tr></thead>
        <tbody>{filtered.map((request) => {
          const items = readRequestItems(request.items);
          const statusView = STOCK_REQUEST_STATUS[request.status];
          return <tr key={request.id}><td><strong>{request.code}</strong><small>{formatDate(request.createdAt)}</small></td><td><span>{branchName(request.fromBranchId)}</span><small>Đến {branchName(request.toBranchId)}</small></td><td>{items.length} dòng · {items.reduce((sum, item) => sum + item.quantity, 0)} sản phẩm</td><td><StatusBadge status={statusView.status}>{statusView.label}</StatusBadge></td><td><div className="hs-stock-operation__actions"><Button aria-label={`Xem ${request.code}`} onClick={() => setDetail(request)} size="sm" variant="secondary"><FaEye /></Button>{request.status === "pending" && <><Button aria-label={`Sửa ${request.code}`} onClick={() => openEdit(request)} size="sm" variant="secondary"><FaPen /></Button><Button aria-label={`Xóa ${request.code}`} onClick={() => setToDelete(request)} size="sm" variant="danger"><FaTrash /></Button></>}</div></td></tr>;
        })}</tbody>
      </DataTableShell>

      <AdminDialog onClose={() => setDetail(null)} open={Boolean(detail)} title={detail ? `Chi tiết ${detail.code}` : "Chi tiết yêu cầu"}>
        {detail && <div className="hs-stock-operation__detail"><dl><div><dt>Chi nhánh yêu cầu</dt><dd>{branchName(detail.fromBranchId)}</dd></div><div><dt>Kho cung cấp</dt><dd>{branchName(detail.toBranchId)}</dd></div><div><dt>Trạng thái</dt><dd><StatusBadge status={STOCK_REQUEST_STATUS[detail.status].status}>{STOCK_REQUEST_STATUS[detail.status].label}</StatusBadge></dd></div></dl><ul>{readRequestItems(detail.items).map((item) => <li key={item.productVariantId}><div><strong>{item.name}</strong><span>{item.note || "Không có ghi chú"}</span></div><strong>{item.quantity}</strong></li>)}</ul>{readRequestHistories(detail.histories).length > 0 && <section aria-labelledby="stock-request-history"><h3 id="stock-request-history">Lịch sử xử lý</h3><ul>{readRequestHistories(detail.histories).map((history, index) => <li key={`${history.action}-${history.createdAt ?? index}`}><div><strong>{history.action}</strong><span>{history.note || "Không có ghi chú"}</span></div><time>{formatDate(history.createdAt)}</time></li>)}</ul></section>}</div>}
      </AdminDialog>

      <AdminDialog onClose={closeEdit} open={Boolean(toEdit)} title={toEdit ? `Sửa ${toEdit.code}` : "Sửa yêu cầu"}>
        {toEdit && <form className="hs-stock-operation__form" onSubmit={submitEdit}>
          {mutationError && <div className="hs-stock-operation__error" role="alert">{mutationError}</div>}
          <AdminFormField label="Kho tổng cung cấp" name="editToBranchId" onChange={(event) => { setEditBranchId(event.target.value); setMutationError(null); }} options={[{ label: "Chọn kho tổng", value: "" }, ...centralBranches.map((branch) => ({ label: `${branch.code} · ${branch.name}`, value: branch.id }))]} required type="select" value={editBranchId} />
          <fieldset className="hs-stock-operation__items"><legend>Sản phẩm yêu cầu</legend>{editItems.map((item, index) => {
            const itemOptions = !item.productVariantId || variants.some((variant) => variant.id === item.productVariantId)
              ? variants
              : [{ id: item.productVariantId, label: `Biến thể #${item.productVariantId}`, stock: 0 }, ...variants];
            return <div className="hs-stock-operation__form-row" key={item.rowId}><AdminFormField label={`Biến thể ${index + 1}`} name={`editProductVariantId-${index}`} onChange={(event) => updateEditItem(index, "productVariantId", event.target.value)} options={[{ label: "Chọn sản phẩm", value: "" }, ...itemOptions.map((variant) => ({ label: `${variant.label} · tồn ${variant.stock}`, value: variant.id }))]} required type="select" value={item.productVariantId} /><AdminFormField label="Số lượng" name={`editQuantity-${index}`} onChange={(event) => updateEditItem(index, "quantity", event.target.value)} required value={item.quantity} /><AdminFormField label="Ghi chú" name={`editNote-${index}`} onChange={(event) => updateEditItem(index, "note", event.target.value)} value={item.note} /><Button aria-label={`Xóa dòng ${index + 1}`} disabled={editItems.length === 1} onClick={() => setEditItems((current) => current.filter((_, itemIndex) => itemIndex !== index))} size="sm" variant="danger"><FaTrash /></Button></div>;
          })}</fieldset>
          <div className="hs-stock-operation__form-actions"><Button onClick={() => setEditItems((current) => [...current, { ...EMPTY_ITEM, rowId: crypto.randomUUID() }])} size="sm" variant="secondary"><FaPlus /> Thêm dòng</Button><Button disabled={!editable} loading={updating} type="submit">Lưu thay đổi</Button></div>
        </form>}
      </AdminDialog>

      <ConfirmDialog confirmLabel="Xóa yêu cầu" description={`Xóa yêu cầu ${toDelete?.code ?? "đã chọn"}? Chỉ yêu cầu đang chờ duyệt mới có thể xóa.`} loading={deleting} onCancel={() => setToDelete(null)} onConfirm={remove} open={Boolean(toDelete)} title="Xác nhận xóa yêu cầu" />
    </section>
  );
};

export default StockRequestPage;
