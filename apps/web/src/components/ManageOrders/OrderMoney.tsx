import { useCallback, useEffect, useRef, useState } from "react";

import { orderMoney, orderMoneyProblem, type PaymentRecord, type RefundRecord } from "../../services/orderMoneyService";
import type { OrderDto } from "../../types/order";
import { AdminFormField } from "../admin/AdminOperations";
import { formatMoney } from "../PaymentPage/checkoutText";
import { Button, StatusBadge, type UiStatus } from "../ui";
import { canReport } from "./orderSteps";

type OrderMoneyProps = {
  /** Only the owner gives money back. */
  canRefund: boolean;
  /** A refund stops the order, and a finished one cancels it. */
  onChanged: () => void;
  onReport: () => void;
  order: OrderDto;
};
type Form = { kind: "refund" | "transfer" | "drop"; id: string };

const paymentView: Record<string, { label: string; status: UiStatus }> = {
  completed: { label: "Đã nhận", status: "success" },
  failed: { label: "Không thành công", status: "neutral" },
  cancelled: { label: "Đã hủy", status: "neutral" },
};
const refundView: Record<string, { label: string; status: UiStatus }> = {
  completed: { label: "Đã hoàn", status: "success" },
  failed: { label: "Không thành công", status: "neutral" },
  cancelled: { label: "Đã bỏ", status: "neutral" },
};
const waiting = { payment: { label: "Chờ kết quả", status: "warning" }, refund: { label: "Chờ chuyển tiền", status: "warning" } } as const;
const providerText: Record<string, string> = { vnpay: "VNPay", cash: "Tiền mặt" };

const isOpen = ({ status }: RefundRecord) => status === "pending" || status === "processing";
const hasMoney = ({ provider, status, refunds }: PaymentRecord) =>
  provider === "vnpay" && status === "completed" && !refunds.some((refund) => isOpen(refund) || refund.status === "completed");

const forms = {
  refund: { label: "Lý do hoàn tiền", missing: "Hãy ghi lý do hoàn tiền.", help: "Đơn sẽ dừng lại cho tới khi bạn chuyển tiền hoặc bỏ khoản hoàn.", submit: "Tạo khoản hoàn", limit: 500 },
  transfer: { label: "Mã giao dịch chuyển tiền", missing: "Hãy nhập mã của lần chuyển tiền.", help: "Lấy mã này ở VNPay hoặc ngân hàng, sau khi bạn đã chuyển tiền cho khách.", submit: "Xác nhận đã chuyển", limit: 100 },
} as const;

export const OrderMoney = ({ canRefund, onChanged, onReport, order }: OrderMoneyProps) => {
  const [payments, setPayments] = useState<PaymentRecord[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [form, setForm] = useState<Form | null>(null);
  const [text, setText] = useState("");
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    setFailed(false);
    try {
      const loaded = await orderMoney.load(order.id);
      if (request === latest.current) setPayments(loaded);
    } catch {
      if (request === latest.current) setFailed(true);
    }
  }, [order.id]);
  useEffect(() => { void load(); return () => { latest.current += 1; }; }, [load]);

  const show = (next: Form | null) => { setForm(next); setText(""); setMissing(false); setError(null); };
  const submit = async () => {
    if (!form || busy.current) return;
    const value = text.trim();
    if (form.kind !== "drop" && !value) { setMissing(true); return; }
    busy.current = true;
    setSaving(true);
    setError(null);
    try {
      if (form.kind === "refund") await orderMoney.openRefund(form.id, value);
      else if (form.kind === "transfer") await orderMoney.completeRefund(form.id, value);
      else await orderMoney.cancelRefund(form.id);
      show(null);
    } catch (problem) {
      setError(orderMoneyProblem(problem));
    } finally {
      busy.current = false;
      setSaving(false);
      // Also after a refusal, because somebody else may have acted first.
      void load();
      onChanged();
    }
  };

  const formFor = (id: string, ...kinds: Form["kind"][]) => {
    if (!form || form.id !== id || !kinds.includes(form.kind)) return null;
    const field = form.kind === "drop" ? null : forms[form.kind];
    return (
      <form className="hs-manage-orders__money-form" noValidate onSubmit={(event) => { event.preventDefault(); void submit(); }}>
        {field
          ? <AdminFormField error={missing ? field.missing : undefined} helperText={field.help} label={field.label} name={form.kind}
              onChange={(event) => { setText(event.target.value.slice(0, field.limit)); setMissing(false); }} required value={text} />
          : <p>Chỉ bỏ khoản hoàn khi bạn chưa chuyển tiền. Sau đó đơn có thể được chuẩn bị và giao tiếp.</p>}
        {error && <div className="hs-manage-orders__error" role="alert">{error}</div>}
        <div className="hs-manage-orders__actions">
          <Button loading={saving} size="sm" type="submit" variant={field ? "primary" : "danger"}>{field?.submit ?? "Bỏ khoản hoàn"}</Button>
          <Button disabled={saving} onClick={() => show(null)} size="sm" variant="secondary">Thôi</Button>
        </div>
      </form>
    );
  };

  const reportable = canReport(order) && Boolean(payments?.some(hasMoney)) && !payments?.some(({ refunds }) => refunds.some(isOpen));
  return (
    <section aria-label="Tiền của đơn" className="hs-manage-orders__money">
      <h3>Tiền của đơn</h3>
      {failed && <div className="hs-manage-orders__error" role="alert">Chưa tải được các khoản tiền. <Button onClick={() => void load()} size="sm" variant="secondary">Tải lại</Button></div>}
      {!failed && !payments && <p role="status">Đang tải các khoản tiền…</p>}
      {payments?.length === 0 && <p>Shop chưa nhận khoản tiền nào cho đơn này.</p>}
      {payments && payments.length > 0 && <ul>
        {payments.map((payment) => {
          const view = paymentView[payment.status] ?? waiting.payment;
          return (
            <li key={payment.id}>
              <div className="hs-manage-orders__money-row">
                <div><strong>{formatMoney(payment.amount)}</strong><span>{providerText[payment.provider] ?? payment.provider}{payment.transactionId && ` · Mã ${payment.transactionId}`}</span></div>
                <StatusBadge status={view.status}>{view.label}</StatusBadge>
              </div>
              {payment.refunds.map((refund) => {
                const refundState = refundView[refund.status] ?? waiting.refund;
                return (
                  <div className="hs-manage-orders__refund" key={refund.id}>
                    <div className="hs-manage-orders__money-row">
                      <div><strong>Hoàn {formatMoney(refund.amount)}</strong><span>{refund.reason}{refund.reference && ` · Mã ${refund.reference}`}</span></div>
                      <StatusBadge status={refundState.status}>{refundState.label}</StatusBadge>
                    </div>
                    {canRefund && isOpen(refund) && (formFor(refund.id, "transfer", "drop") ?? <div className="hs-manage-orders__actions">
                      <Button onClick={() => show({ kind: "transfer", id: refund.id })} size="sm">Đã chuyển tiền</Button>
                      <Button onClick={() => show({ kind: "drop", id: refund.id })} size="sm" variant="secondary">Bỏ hoàn</Button>
                    </div>)}
                  </div>
                );
              })}
              {canRefund && order.status !== "COMPLETED" && hasMoney(payment)
                && (formFor(payment.id, "refund") ?? <div className="hs-manage-orders__actions"><Button onClick={() => show({ kind: "refund", id: payment.id })} size="sm" variant="secondary">Hoàn tiền</Button></div>)}
            </li>
          );
        })}
      </ul>}
      {reportable && <div className="hs-manage-orders__actions"><Button onClick={onReport} size="sm" variant="secondary">Báo sự cố</Button></div>}
    </section>
  );
};
