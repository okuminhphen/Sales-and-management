import { apiErrorMessage, apiMessage } from "../../utils/apiMessage";
import { useRef, useState } from "react";
import { isAxiosError } from "axios";
import { AdminFormField } from "./AdminOperations";
import { Button } from "../ui";
import { approveTransferDiscrepancy, completeTransferReceipt, dispatchTransferReceipt, recordTransferDiscrepancy, type TransferReceiveItem } from "../../services/transferReceiptService";
import { parseV2EntityId } from "../../services/database-v2.contract";
import type { TransferReceiptDto } from "../../types/inventory";

type Props = { receipt: TransferReceiptDto; accountId: string; globalActor: boolean; branchId: string | null; onChanged: () => Promise<void> };
export default function TransferLifecycleActions({ receipt, accountId, globalActor, branchId, onChanged }: Props) {
  const [quantities, setQuantities] = useState<Record<string, TransferReceiveItem>>({});
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [confirm, setConfirm] = useState<"dispatch" | "receive" | "approve-discrepancy" | null>(null);
  const items = (receipt.items ?? []).flatMap(value => {
    if (!value || typeof value !== "object") return [];
    const item = value as Record<string, unknown>;
    const id = parseV2EntityId(item.id);
    return id && Number.isSafeInteger(item.quantity) && Number(item.quantity) > 0 ? [{ id, quantity: Number(item.quantity) }] : [];
  });
  const history = (receipt.histories ?? []).filter(value => typeof value === "object" && value !== null) as { action?: string; performedBy?: string }[];
  const recorded = [...history].reverse().find(value => value.action === "RECEIPT_RECORDED");
  const canDispatch = globalActor || branchId === receipt.fromBranchId;
  const canReceive = globalActor || branchId === receipt.toBranchId;
  const current = items.map(item => quantities[item.id] ?? { itemId: item.id, receivedQuantity: item.quantity, lostQuantity: 0, nonSellableQuantity: 0 });
  const discrepancy = current.some(item => item.lostQuantity > 0 || item.nonSellableQuantity > 0);
  const run = async () => {
    if (busy || lock.current || !confirm) return;
    lock.current = true;
    setBusy(true); setError(null);
    try {
      let response;
      const noteLength = note.trim().length;
      if ((confirm === "approve-discrepancy" || (confirm === "receive" && discrepancy)) && (noteLength < 1 || noteLength > 500)) throw new Error("Nhập lý do từ 1 đến 500 ký tự.");
      if (confirm === "receive" && current.some(item => [item.receivedQuantity, item.lostQuantity, item.nonSellableQuantity].some(value => !Number.isSafeInteger(value) || value < 0))) throw new Error("Số lượng phải là số nguyên không âm.");
      if (confirm === "dispatch") response = await dispatchTransferReceipt(receipt.id);
      else if (confirm === "approve-discrepancy") response = await approveTransferDiscrepancy(receipt.id, note);
      else {
        if (items.length !== (receipt.items ?? []).length || items.length === 0 || current.some((item, index) =>
          item.receivedQuantity + item.lostQuantity + item.nonSellableQuantity !== items[index].quantity)) {
          throw new Error("Tổng số nhận + thiếu + hỏng phải bằng số gửi của từng dòng.");
        }
        response = discrepancy ? await recordTransferDiscrepancy(receipt.id, { items: current, note })
          : await completeTransferReceipt(receipt.id, { items: current });
      }
      if (+response.data.EC !== 0) throw new Error(apiMessage(response.data.EM, "Thao tác chưa hoàn tất"));
      setConfirm(null);
      await onChanged();
    } catch (failure) {
      setError(isAxiosError(failure) ? apiErrorMessage(failure, "Không thể xử lý phiếu. Kiểm tra quyền và tải lại.") : failure instanceof TypeError ? "Dữ liệu nhập chưa hợp lệ. Kiểm tra số lượng và lý do rồi thử lại." : failure instanceof Error ? failure.message : "Không thể xử lý phiếu.");
    } finally { lock.current = false; setBusy(false); }
  };
  return <section aria-label="Xử lý giao nhận phiếu">
    {error && <p role="alert">{error}</p>}
    {receipt.status === "approved" && canDispatch && <Button disabled={busy} onClick={() => setConfirm("dispatch")}>Xuất kho / bắt đầu vận chuyển</Button>}
    {receipt.status === "in_transit" && canReceive && !recorded && <>
      <p>Nhập số kiểm đếm thực tế. Hàng thiếu/hỏng phải lập biên bản và được người khác duyệt; chưa tự cộng kho nhận.</p>
      {items.map((item, index) => <fieldset key={item.id}><legend>Dòng #{item.id} · đã gửi {item.quantity}</legend>
        {(["receivedQuantity", "lostQuantity", "nonSellableQuantity"] as const).map((field, fieldIndex) =>
          <AdminFormField key={field} label={["Nhận tốt", "Thiếu", "Hỏng / không bán được"][fieldIndex]} name={`${item.id}-${field}`} type="number" value={String(current[index][field])}
            onChange={event => setQuantities(values => ({ ...values, [item.id]: { ...current[index], [field]: Number(event.target.value) } }))} />)}
      </fieldset>)}
      {discrepancy && <AdminFormField label="Lý do chênh lệch" name="discrepancy-note" type="textarea" value={note} onChange={event => setNote(event.target.value)} />}
      <Button disabled={busy || items.length === 0} onClick={() => setConfirm("receive")}>{discrepancy ? "Lập biên bản chênh lệch" : "Xác nhận nhận đủ hàng"}</Button>
    </>}
    {receipt.status === "in_transit" && recorded && <>
      <p>Đã lập biên bản. Cần tài khoản quản trị có quyền duyệt và khác người ghi nhận #{recorded.performedBy}.</p>
      {globalActor && recorded.performedBy !== accountId && <><AdminFormField label="Ghi chú phê duyệt" name="approval-note" value={note} onChange={event => setNote(event.target.value)} /><Button disabled={busy} onClick={() => setConfirm("approve-discrepancy")}>Duyệt chênh lệch</Button></>}
    </>}
    {confirm && <section aria-label="Xác nhận thao tác kho"><p>Thao tác sẽ được ghi lịch sử và có thể thay đổi tồn kho. Kiểm tra số liệu trước khi xác nhận.</p><Button disabled={busy} onClick={() => setConfirm(null)} variant="secondary">Hủy thao tác</Button><Button loading={busy} onClick={() => void run()}>Xác nhận</Button></section>}
  </section>;
}
