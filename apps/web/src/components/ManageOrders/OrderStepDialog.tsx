import { useRef, useState } from "react";
import { isAxiosError } from "axios";

import { takeOrderStep, type OrderStep } from "../../services/orderService";
import type { OrderDto } from "../../types/order";
import { AdminDialog, AdminFormField } from "../admin/AdminOperations";
import { formatMoney } from "../PaymentPage/checkoutText";
import { Button } from "../ui";
import { cashDue, refusalText, stepText, type StepAction } from "./orderSteps";

type OrderStepDialogProps = {
  action: StepAction;
  onClose: () => void;
  onDone: () => void;
  /** Somebody else moved the order, so what this screen shows is old. */
  onStale: (message: string) => void;
  order: OrderDto;
};

const paidNote = (order: OrderDto): string => {
  if (order.paymentMode === "vnpay") return "Đã trả qua VNPay. Không thu thêm tiền.";
  return order.paymentMode ? "Khách không phải trả tiền cho đơn này." : "Đã trả trước. Không thu thêm tiền.";
};

export const OrderStepDialog = ({ action, onClose, onDone, onStale, order }: OrderStepDialogProps) => {
  const [reason, setReason] = useState("");
  const [reasonMissing, setReasonMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const cash = cashDue(order);
  const needsReason = action === "cancel" || action === "exception";

  const submit = async () => {
    if (busy.current) return;
    if (needsReason && !reason.trim()) { setReasonMissing(true); return; }
    const step: OrderStep = action === "cancel" || action === "exception" ? { action, reason: reason.trim() } : action === "handover" ? { action, cashReceived: cash } : { action };
    busy.current = true;
    setSaving(true);
    setError(null);
    try {
      await takeOrderStep(order.id, step);
      onDone();
    } catch (problem) {
      // Without a code nobody knows whether the step was taken.
      const code = isAxiosError<{ error?: { code?: string } }>(problem) ? problem.response?.data?.error?.code : undefined;
      if (code === "ORDER_STATE_CHANGED") { onStale(refusalText(code)); return; }
      setSaving(false);
      setError(refusalText(code));
    } finally {
      busy.current = false;
    }
  };

  const submitLabel = {
    confirm: "Xác nhận đơn",
    ready: "Hàng đã sẵn sàng",
    handover: cash ? `Đã nhận ${formatMoney(cash)} và giao hàng` : "Đã giao hàng",
    exception: "Báo sự cố",
    cancel: "Hủy đơn hàng",
  }[action];

  return (
    <AdminDialog
      footer={<>
        <Button data-autofocus disabled={saving} onClick={onClose} variant="secondary">Quay lại</Button>
        <Button loading={saving} onClick={submit} variant={action === "cancel" ? "danger" : "primary"}>{submitLabel}</Button>
      </>}
      onClose={() => !saving && onClose()} open title={stepText[action].title}>
      <div className="hs-manage-orders__step">
        <p><strong>{order.code}</strong> · {order.customerName || "Khách tại quầy"}{order.customerPhone && ` · ${order.customerPhone}`}</p>
        {action === "confirm" && <p>Hãy kiểm tra còn đủ hàng ở chi nhánh. Sau khi xác nhận, hàng được giữ cho khách và khách có 48 giờ để đến lấy.</p>}
        {action === "ready" && <p>Hàng đã đóng gói và để ở quầy. Khách sẽ thấy đơn này sẵn sàng để lấy.</p>}
        {action === "handover" && (cash
          ? <dl className="hs-manage-orders__cash"><dt>Thu của khách</dt><dd>{formatMoney(cash)}</dd></dl>
          : <p>{paidNote(order)}</p>)}
        {needsReason && <>
          <p>{action === "cancel" ? "Hàng và voucher của đơn được trả lại ngay. Đơn đã hủy không mở lại được."
            : "Đơn dừng lại và chưa thể bàn giao. Khi xử lý xong, hãy đưa đơn đi tiếp hoặc nhờ chủ shop hoàn tiền."}</p>
          <AdminFormField error={reasonMissing ? (action === "cancel" ? "Hãy ghi lý do hủy." : "Hãy ghi điều đã xảy ra.") : undefined}
            helperText="Lý do được lưu trong lịch sử của đơn." label={action === "cancel" ? "Lý do hủy" : "Điều đã xảy ra"} name="reason"
            onChange={(event) => { setReason(event.target.value.slice(0, 500)); setReasonMissing(false); }} required rows={2} type="textarea" value={reason} />
        </>}
        {error && <div className="hs-manage-orders__error" role="alert">{error}</div>}
      </div>
    </AdminDialog>
  );
};
