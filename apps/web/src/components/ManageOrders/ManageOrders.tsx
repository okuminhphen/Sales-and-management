import { useCallback, useEffect, useRef, useState } from "react";
import { FaEye, FaTimes } from "react-icons/fa";
import { useSearchParams } from "react-router-dom";

import { getAllBranches } from "../../services/branchService";
import { parseV2EntityId } from "../../services/database-v2.contract";
import { readShopOrder } from "../../services/orderService";
import { orderNeeds, shopOrders, type OrderNeed, type ShopOrder, type ShopOrderPage, type ShopOrderQuery } from "../../services/shopOrdersService";
import { useAppSelector } from "../../store/hooks";
import type { OrderDto, OrderStatus } from "../../types/order";
import { fulfillmentStatusText } from "../../utils/fulfillmentText";
import { AdminDialog, AdminFormField, AdminPageHeader, AdminToolbar, DataTableShell } from "../admin/AdminOperations";
import { isShopWideRole } from "../AdminShell/adminNavigation";
import { formatMoney, paymentModeText } from "../PaymentPage/checkoutText";
import { Button, StatusBadge } from "../ui";
import { formatDate, fulfillmentLabel, OrderDetail } from "./OrderDetail";
import { orderStatusView } from "./orderStatusView";
import { isAboutMoney, needView } from "./orderNeeds";
import { canCancel, doneText, nextStep, stepText, type StepAction } from "./orderSteps";
import { OrderStepDialog } from "./OrderStepDialog";
import "./ManageOrdersOperations.scss";

type View = OrderNeed | "any" | "all";
type Status = NonNullable<ShopOrderQuery["status"]>;
const statuses = (Object.keys(orderStatusView) as OrderStatus[]).map((code) => ({ value: code.toLowerCase() as Status, label: orderStatusView[code].label }));
const statusOptions = [{ label: "Tất cả trạng thái", value: "" }, ...statuses];

const OrderState = ({ order }: { order: ShopOrder }) => {
  const { need, status, fulfillmentStatus, pickupDueAt } = order;
  const shown = need && need !== "confirm" ? needView[need] : orderStatusView[status];
  const stopped = fulfillmentStatus === "exception" && need !== "exception";
  const details = [shown !== orderStatusView[status] && orderStatusView[status].label,
    (status === "CONFIRMED" && fulfillmentStatus !== "exception" || stopped) && fulfillmentStatusText[fulfillmentStatus]].filter(Boolean);
  return <>
    <StatusBadge status={shown.status}>{shown.label}</StatusBadge>
    {details.length > 0 && <small>{details.join(" · ")}</small>}
    {status === "CONFIRMED" && pickupDueAt && <small>Giữ đến {formatDate(pickupDueAt)}</small>}
  </>;
};

const ManageOrders = () => {
  const adminInfo = useAppSelector((state) => state.admin.adminInfo);
  const [params, setParams] = useSearchParams();
  const view: View = ["all", ...orderNeeds].includes(params.get("need") ?? "") ? params.get("need") as View : "any";
  const status = view === "all" ? statuses.find(({ value }) => value === params.get("status"))?.value : undefined;
  const requestedOrderId = parseV2EntityId(params.get("order"));
  // What was typed can be the name or number of a customer, so it stays out of the address.
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  const filter = `${view}:${status ?? ""}:${search}`;
  const [turned, setTurned] = useState({ filter, page: 1 });
  const page = turned.filter === filter ? turned.page : 1;

  const [found, setFound] = useState<ShopOrderPage | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<OrderDto | null>(null);
  const [step, setStep] = useState<{ order: OrderDto; action: StepAction } | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [stale, setStale] = useState<string | null>(null);
  const latest = useRef(0);

  const [branchNames, setBranchNames] = useState(new Map<string, string>());
  useEffect(() => {
    let active = true;
    getAllBranches().then(({ data }) => {
      if (active) setBranchNames(new Map(data.DT.map(({ id, name }) => [String(id), name])));
    }, () => { /* Keep the branch ID when the directory is unavailable. */ });
    return () => { active = false; };
  }, []);

  const load = useCallback(async () => {
    const request = ++latest.current;
    setLoading(true);
    try {
      const read = await shopOrders.list({ ...(view !== "all" && { need: view }), ...(status && { status }), search, page });
      if (request !== latest.current) return;
      setFound(read);
      setFailed(false);
    } catch {
      if (request !== latest.current) return;
      setFailed(true);
    }
    setLoading(false);
  }, [view, status, search, page]);
  useEffect(() => { void load(); return () => { latest.current += 1; }; }, [load]);
  useEffect(() => { const wait = window.setTimeout(() => setSearch(typed.trim()), 300); return () => window.clearTimeout(wait); }, [typed]);
  useEffect(() => {
    if (!requestedOrderId) return;
    let active = true;
    readShopOrder(requestedOrderId).then(
      (order) => { if (active) setDetail(order); },
      () => {
        if (!active) return;
        setStale("Không mở được đơn hàng đã chọn. Hãy tìm lại trong danh sách đơn.");
        setParams((current) => {
          const changed = new URLSearchParams(current);
          changed.delete("order");
          return changed;
        }, { replace: true });
      },
    );
    return () => { active = false; };
  }, [requestedOrderId, setParams]);

  const show = (next: { need?: View; status?: string }) => setParams((current) => {
    const changed = new URLSearchParams(current);
    changed.delete("order");
    for (const name of ["need", "status"] as const) {
      const value = next[name];
      if (value && value !== "any") changed.set(name, value); else changed.delete(name);
    }
    return changed;
  });
  const closeDetail = () => {
    setDetail(null);
    if (!params.has("order")) return;
    setParams((current) => {
      const changed = new URLSearchParams(current);
      changed.delete("order");
      return changed;
    }, { replace: true });
  };
  const openStep = (order: OrderDto, action: StepAction) => { setDone(null); setStale(null); setStep({ order, action }); };
  const finishStep = () => {
    if (step) setDone(`${doneText[step.action]} đơn ${step.order.code}`);
    setStep(null);
    void load();
  };
  const showStale = (message: string) => { setStep(null); setStale(message); void load(); };
  /** Giving money back moves the order, perhaps out of this list, so the open one is read by itself. */
  const refreshDetail = (id: string) => {
    void load();
    readShopOrder(id).then((order) => setDetail((open) => (open?.id === id ? order : open)), () => undefined);
  };

  const orders = found?.orders ?? [];
  const waiting = found ? orderNeeds.reduce((sum, need) => sum + found.needs[need], 0) : null;
  const pages = found ? Math.max(1, Math.ceil(found.totalItems / found.limit)) : 1;
  const chip = (value: View, label: string, count?: number | null) => (
    <Button aria-pressed={view === value} key={value} onClick={() => show({ need: value })} size="sm" variant={view === value ? "primary" : "secondary"}>{label}{count != null && ` ${count}`}</Button>
  );
  const emptyMessage = search ? "Không có đơn nào khớp từ khóa." : view === "any" ? "Không có đơn nào đang chờ bạn." : "Không có đơn nào trong mục này.";

  return (
    <section className="hs-manage-orders">
      <AdminPageHeader action={<Button loading={loading && Boolean(found)} onClick={() => void load()} variant="secondary">Làm mới</Button>} description="Bắt đầu từ các đơn đang chờ shop, rồi đưa từng đơn tới khi khách nhận hàng." eyebrow="Vận hành" title="Quản lý đơn hàng" />
      {stale && <div className="hs-manage-orders__error" role="alert">{stale}</div>}
      <div aria-label="Kết quả" className="hs-manage-orders__done" role="status">{done}</div>
      <nav aria-label="Lọc đơn theo việc cần làm" className="hs-manage-orders__views">
        {chip("any", "Cần xử lý", waiting)}
        {orderNeeds.filter((need) => view === need || found?.needs[need]).map((need) => chip(need, needView[need].label, found?.needs[need]))}
        {chip("all", "Tất cả đơn")}
      </nav>
      <AdminToolbar onClear={() => setTyped("")} onSearchChange={setTyped} resultCount={found?.totalItems ?? 0} searchPlaceholder="Mã đơn, tên hoặc số điện thoại" searchValue={typed}>
        {view === "all" && <AdminFormField label="Trạng thái" name="status" onChange={(event) => show({ need: "all", status: event.target.value })} options={statusOptions} type="select" value={status ?? ""} />}
      </AdminToolbar>
      <DataTableShell caption="Danh sách đơn hàng" empty={orders.length === 0} emptyMessage={emptyMessage} error={failed ? "Chưa đọc được danh sách đơn hàng." : null} loading={!found && !failed} onRetry={() => void load()}>
        <thead><tr><th scope="col">Đơn hàng</th><th scope="col">Khách hàng</th><th scope="col">Nhận hàng</th><th scope="col">Tổng tiền</th><th scope="col">Trạng thái</th><th scope="col"><span className="hs-visually-hidden">Thao tác</span></th></tr></thead>
        <tbody>{orders.map((order) => {
          const next = nextStep(order);
          return <tr key={order.id}>
            <td><strong>{order.code}</strong><small>{formatDate(order.orderDate)}</small></td>
            <td><span>{order.customerName || "Khách tại quầy"}</span><small>{order.customerPhone || order.customerEmail || "Không có liên hệ"}</small></td>
            <td>{fulfillmentLabel(order, branchNames.get(order.branchId))}</td>
            <td><strong>{formatMoney(order.totalPrice)}</strong>{order.paymentMode && <small>{paymentModeText[order.paymentMode].label}</small>}</td>
            <td><OrderState order={order} /></td>
            <td><div className="hs-manage-orders__actions">
              {isAboutMoney(order.need)
                ? <Button aria-label={`Xem tiền ${order.code}`} onClick={() => setDetail(order)} size="sm">Xem tiền</Button>
                : <>
                  {next && <Button aria-label={`${stepText[next].button} ${order.code}`} onClick={() => openStep(order, next)} size="sm">{stepText[next].button}</Button>}
                  <Button aria-label={`Xem ${order.code}`} onClick={() => setDetail(order)} size="sm" variant="secondary"><FaEye /></Button>
                  {canCancel(order) && <Button aria-label={`Hủy ${order.code}`} onClick={() => openStep(order, "cancel")} size="sm" variant="danger"><FaTimes /></Button>}
                </>}
            </div></td>
          </tr>;
        })}</tbody>
      </DataTableShell>
      {found && !failed && (pages > 1 || page > 1) && <nav aria-label="Trang danh sách đơn hàng" className="hs-manage-orders__pages">
        <Button disabled={page <= 1} onClick={() => setTurned({ filter, page: page - 1 })} variant="secondary">Trang trước</Button>
        <span>Trang {page} / {pages}</span>
        <Button disabled={page >= pages} onClick={() => setTurned({ filter, page: page + 1 })} variant="secondary">Trang sau</Button>
      </nav>}

      <AdminDialog onClose={closeDetail} open={Boolean(detail)} title={detail ? `Chi tiết ${detail.code}` : "Chi tiết đơn hàng"}>
        {detail && <OrderDetail branchName={branchNames.get(detail.branchId)} canRefund={Boolean(adminInfo && isShopWideRole(adminInfo.role))} onChanged={() => refreshDetail(detail.id)}
          onReport={() => { closeDetail(); openStep(detail, "exception"); }} order={detail} />}
      </AdminDialog>

      {step && <OrderStepDialog action={step.action} key={`${step.order.id}:${step.action}`} onClose={() => setStep(null)} onDone={finishStep} onStale={showStale} order={step.order} />}
    </section>
  );
};

export default ManageOrders;
