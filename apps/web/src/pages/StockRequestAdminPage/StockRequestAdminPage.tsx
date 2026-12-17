import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { FaCheck, FaEye, FaTimes } from "react-icons/fa";

import {
  AdminDialog,
  AdminFormField,
  AdminPageHeader,
  AdminToolbar,
  ConfirmDialog,
  DataTableShell,
} from "../../components/admin/AdminOperations";
import { Button, StatusBadge } from "../../components/ui";
import { useAppDispatch, useAppSelector } from "../../store/hooks";
import { fetchBranches } from "../../store/slices/branchSlice";
import { approveStockRequestThunk, fetchPendingStockRequests, rejectStockRequestThunk } from "../../store/slices/stockRequestSlice";
import type { StockRequestDto } from "../../types/inventory";
import { readRequestItems, STOCK_REQUEST_STATUS } from "../StockRequestPage/StockRequestPage";
import "../StockOperations.scss";

export const normalizeRejectNote = (value: string): string => value.trim();

const StockRequestAdminPage = () => {
  const dispatch = useAppDispatch();
  const { requests, loading, error } = useAppSelector((state) => state.stockRequest);
  const { branches } = useAppSelector((state) => state.branch);
  const [search, setSearch] = useState("");
  const [branchFilter, setBranchFilter] = useState("all");
  const [detail, setDetail] = useState<StockRequestDto | null>(null);
  const [toApprove, setToApprove] = useState<StockRequestDto | null>(null);
  const [toReject, setToReject] = useState<StockRequestDto | null>(null);
  const [rejectNote, setRejectNote] = useState("");
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [mutating, setMutating] = useState(false);
  const mutationBusy = useRef(false);

  useEffect(() => {
    void dispatch(fetchPendingStockRequests());
    void dispatch(fetchBranches());
  }, [dispatch]);

  const filtered = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("vi");
    return requests.filter((request) => (branchFilter === "all" || request.fromBranchId === branchFilter) && (!term || request.code.toLocaleLowerCase("vi").includes(term)));
  }, [branchFilter, requests, search]);

  const branchName = (id: string) => branches.find((branch) => branch.id === id)?.name ?? `Chi nhánh #${id}`;

  const approve = async () => {
    if (!toApprove || mutationBusy.current) return;
    mutationBusy.current = true;
    setMutating(true);
    setMutationError(null);
    try {
      await dispatch(approveStockRequestThunk(toApprove.id)).unwrap();
      setToApprove(current => current?.id === toApprove.id ? null : current);
    } catch (approveError) {
      setMutationError(typeof approveError === "string" ? approveError : "Không thể duyệt yêu cầu.");
      setToApprove(current => current?.id === toApprove.id ? null : current);
      void dispatch(fetchPendingStockRequests());
    } finally {
      mutationBusy.current = false;
      setMutating(false);
    }
  };

  const reject = async () => {
    if (!toReject || mutationBusy.current) return;
    const note = normalizeRejectNote(rejectNote);
    if (!note || note.length > 500) {
      setMutationError("Vui lòng nhập lý do từ chối từ 1 đến 500 ký tự.");
      return;
    }
    mutationBusy.current = true; setMutating(true);
    setMutationError(null);
    try {
      await dispatch(rejectStockRequestThunk({ id: toReject.id, note })).unwrap();
      setToReject(current => current?.id === toReject.id ? null : current);
      setRejectNote("");
    } catch (rejectError) {
      setMutationError(typeof rejectError === "string" ? rejectError : "Không thể từ chối yêu cầu.");
      void dispatch(fetchPendingStockRequests());
    } finally {
      mutationBusy.current = false;
      setMutating(false);
    }
  };

  return (
    <section className="hs-stock-operation">
      <AdminPageHeader description="Kiểm tra tuyến kho và số lượng trước khi duyệt yêu cầu từ các chi nhánh." eyebrow="Kho tổng" title="Duyệt yêu cầu tồn kho" />
      {mutationError && !toReject && <div className="hs-stock-operation__error" role="alert">{mutationError}</div>}
      <AdminToolbar onClear={() => { setSearch(""); setBranchFilter("all"); }} onSearchChange={setSearch} resultCount={filtered.length} searchPlaceholder="Mã yêu cầu" searchValue={search}>
        <AdminFormField label="Chi nhánh yêu cầu" name="branch" onChange={(event: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setBranchFilter(event.target.value)} options={[{ label: "Tất cả chi nhánh", value: "all" }, ...branches.filter((branch) => branch.type === "branch").map((branch) => ({ label: branch.name, value: branch.id }))]} type="select" value={branchFilter} />
      </AdminToolbar>
      <DataTableShell caption="Hàng đợi yêu cầu tồn kho" empty={filtered.length === 0} error={error} loading={loading} onRetry={() => void dispatch(fetchPendingStockRequests())}>
        <thead><tr><th scope="col">Yêu cầu</th><th scope="col">Chi nhánh</th><th scope="col">Kho cung cấp</th><th scope="col">Sản phẩm</th><th scope="col">Trạng thái</th><th scope="col"><span className="hs-visually-hidden">Thao tác</span></th></tr></thead>
        <tbody>{filtered.map((request) => <tr key={request.id}><td><strong>{request.code}</strong><small>Người tạo #{request.createdBy}</small></td><td>{branchName(request.fromBranchId)}</td><td>{branchName(request.toBranchId)}</td><td>{readRequestItems(request.items).length} dòng</td><td><StatusBadge status={STOCK_REQUEST_STATUS[request.status].status}>{STOCK_REQUEST_STATUS[request.status].label}</StatusBadge></td><td><div className="hs-stock-operation__actions"><Button aria-label={`Xem ${request.code}`} onClick={() => setDetail(request)} size="sm" variant="secondary"><FaEye /></Button><Button aria-label={`Duyệt ${request.code}`} onClick={() => setToApprove(request)} size="sm"><FaCheck /></Button><Button aria-label={`Từ chối ${request.code}`} onClick={() => { setToReject(request); setRejectNote(""); setMutationError(null); }} size="sm" variant="danger"><FaTimes /></Button></div></td></tr>)}</tbody>
      </DataTableShell>

      <AdminDialog onClose={() => setDetail(null)} open={Boolean(detail)} title={detail ? `Chi tiết ${detail.code}` : "Chi tiết yêu cầu"}>{detail && <div className="hs-stock-operation__detail"><dl><div><dt>Chi nhánh yêu cầu</dt><dd>{branchName(detail.fromBranchId)}</dd></div><div><dt>Kho cung cấp</dt><dd>{branchName(detail.toBranchId)}</dd></div></dl><ul>{readRequestItems(detail.items).map((item) => <li key={item.productSizeId}><div><strong>Biến thể #{item.productSizeId}</strong><span>{item.note || "Không có ghi chú"}</span></div><strong>{item.quantity}</strong></li>)}</ul></div>}</AdminDialog>
      <ConfirmDialog confirmLabel="Duyệt yêu cầu" description={`Duyệt ${toApprove?.code ?? "yêu cầu đã chọn"} và tạo luồng chuyển kho tương ứng?`} loading={mutating} onCancel={() => setToApprove(null)} onConfirm={approve} open={Boolean(toApprove)} title="Xác nhận duyệt yêu cầu" />
      <AdminDialog description="Lý do sẽ được lưu cùng lịch sử xử lý yêu cầu." footer={<><Button data-autofocus disabled={mutating} onClick={() => setToReject(null)} variant="secondary">Hủy</Button><Button loading={mutating} onClick={reject} variant="danger">Từ chối yêu cầu</Button></>} onClose={() => !mutating && setToReject(null)} open={Boolean(toReject)} title="Từ chối yêu cầu">
        <div className="hs-stock-operation__form"><AdminFormField label="Lý do từ chối" name="rejectNote" onChange={(event) => { setRejectNote(event.target.value); setMutationError(null); }} required rows={4} type="textarea" value={rejectNote} />{mutationError && <div className="hs-stock-operation__error" role="alert">{mutationError}</div>}</div>
      </AdminDialog>
    </section>
  );
};

export default StockRequestAdminPage;
