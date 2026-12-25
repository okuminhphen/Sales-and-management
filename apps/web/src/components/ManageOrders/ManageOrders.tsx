import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from "react";
import { FaEye, FaSync, FaTimes } from "react-icons/fa";

import {
  AdminDialog,
  AdminFormField,
  AdminPageHeader,
  AdminToolbar,
  DataTableShell,
} from "../admin/AdminOperations";
import { Button, StatusBadge, Surface, type UiStatus } from "../ui";
import { isAdminRole, isShopWideRole } from "../AdminShell/adminNavigation";
import { choiceText } from "../../utils/choices";
import { fulfillmentStatusText } from "../../utils/fulfillmentText";
import { formatMoney, paymentModeText } from "../PaymentPage/checkoutText";
import { useAppDispatch, useAppSelector } from "../../store/hooks";
import { fetchOrdersThunk } from "../../store/slices/orderSlice";
import type { OrderDto, OrderStatus } from "../../types/order";
import { canCancel, nextStep, stepText, type StepAction } from "./orderSteps";
import { OrderMoney } from "./OrderMoney";
import { OrderStepDialog } from "./OrderStepDialog";
import "./ManageOrdersOperations.scss";

type OrderFilter = "ALL" | OrderStatus;
type OrderStatusView = { label: string; status: UiStatus };

const ORDER_STATUS_VIEW: Record<OrderStatus, OrderStatusView> = {
  CANCELLED: { label: "Đã hủy", status: "danger" },
  COMPLETED: { label: "Hoàn tất", status: "success" },
  CONFIRMED: { label: "Đã xác nhận", status: "info" },
  PENDING: { label: "Chờ xác nhận", status: "warning" },
};

const formatDate = (value: string): string => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" });
};

const fulfillmentLabel = (order: OrderDto): string => {
  if (order.fulfillmentType === "delivery") return order.shipment?.trackingNumber ? `Giao hàng · ${order.shipment.trackingNumber}` : "Giao hàng";
  if (order.fulfillmentType === "store_pickup") return `Nhận tại chi nhánh #${order.branchId}`;
  return `Tại quầy chi nhánh #${order.branchId}`;
};

const ManageOrders = () => {
  const dispatch = useAppDispatch();
  const adminInfo = useAppSelector((state) => state.admin.adminInfo);
  const { orders, status, error } = useAppSelector((state) => state.orders);
  const [filter, setFilter] = useState<OrderFilter>("ALL");
  const [search, setSearch] = useState("");
  const [detailId, setDetailId] = useState<string | null>(null);
  // The order as it is now, because giving money back moves it.
  const detailOrder = orders.find(({ id }) => id === detailId) ?? null;
  const [step, setStep] = useState<{ order: OrderDto; action: StepAction } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const refresh = useCallback(() => {
    if (!adminInfo || !isAdminRole(adminInfo.role)) return;
    void dispatch(fetchOrdersThunk({ role: adminInfo.role, branchId: isShopWideRole(adminInfo.role) ? null : adminInfo.branchId }));
  }, [adminInfo, dispatch]);

  useEffect(() => { refresh(); }, [refresh]);

  const filtered = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("vi");
    return orders.filter((order) => {
      const matchesStatus = filter === "ALL" || order.status === filter;
      const matchesSearch = !term || [order.code, order.customerName ?? "", order.customerPhone ?? "", order.customerEmail ?? ""].some((value) => value.toLocaleLowerCase("vi").includes(term));
      return matchesStatus && matchesSearch;
    });
  }, [filter, orders, search]);

  const statusOptions = useMemo(() => [
    { label: "Tất cả trạng thái", value: "ALL" },
    ...Object.entries(ORDER_STATUS_VIEW).map(([value, view]) => ({ label: view.label, value })),
  ], []);

  const openStep = (order: OrderDto, action: StepAction) => { setNotice(null); setStep({ order, action }); };
  const showStale = (message: string) => { setStep(null); setNotice(message); refresh(); };

  const handleFilter = (event: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    setFilter(event.target.value as OrderFilter);
  };

  return (
    <section className="hs-manage-orders">
      <AdminPageHeader action={<Button onClick={refresh} variant="secondary"><FaSync /> Làm mới</Button>} description="Theo dõi đơn theo phạm vi được cấp quyền và đưa từng đơn qua các bước tới khi khách nhận hàng." eyebrow="Fulfillment" title="Quản lý đơn hàng" />
      {notice && <div className="hs-manage-orders__error" role="alert">{notice}</div>}
      <AdminToolbar onClear={() => { setSearch(""); setFilter("ALL"); }} onSearchChange={setSearch} resultCount={filtered.length} searchPlaceholder="Mã đơn hoặc khách hàng" searchValue={search}>
        <AdminFormField label="Trạng thái" name="status" onChange={handleFilter} options={statusOptions} type="select" value={filter} />
      </AdminToolbar>
      <DataTableShell caption="Danh sách đơn hàng" empty={filtered.length === 0} error={error} loading={status === "loading"} onRetry={refresh}>
        <thead><tr><th scope="col">Đơn hàng</th><th scope="col">Khách hàng</th><th scope="col">Nhận hàng</th><th scope="col">Tổng tiền</th><th scope="col">Trạng thái</th><th scope="col"><span className="hs-visually-hidden">Thao tác</span></th></tr></thead>
        <tbody>{filtered.map((order) => {
          const statusView = ORDER_STATUS_VIEW[order.status];
          const next = nextStep(order);
          return <tr key={order.id}>
            <td><strong>{order.code}</strong><small>{formatDate(order.orderDate)}</small></td>
            <td><span>{order.customerName || "Khách tại quầy"}</span><small>{order.customerPhone || order.customerEmail || "Không có liên hệ"}</small></td>
            <td>{fulfillmentLabel(order)}</td>
            <td><strong>{formatMoney(order.totalPrice)}</strong>{order.paymentMode && <small>{paymentModeText[order.paymentMode].label}</small>}</td>
            <td><StatusBadge status={statusView.status}>{statusView.label}</StatusBadge>
              {order.fulfillmentStatus === "exception" ? <StatusBadge status="danger">{fulfillmentStatusText.exception}</StatusBadge>
                : order.status === "CONFIRMED" && <small>{fulfillmentStatusText[order.fulfillmentStatus]}</small>}
              {order.status === "CONFIRMED" && order.pickupDueAt && <small>Giữ đến {formatDate(order.pickupDueAt)}</small>}</td>
            <td><div className="hs-manage-orders__actions">
              {next && <Button aria-label={`${stepText[next].button} ${order.code}`} onClick={() => openStep(order, next)} size="sm">{stepText[next].button}</Button>}
              <Button aria-label={`Xem ${order.code}`} onClick={() => setDetailId(order.id)} size="sm" variant="secondary"><FaEye /></Button>
              {canCancel(order) && <Button aria-label={`Hủy ${order.code}`} onClick={() => openStep(order, "cancel")} size="sm" variant="danger"><FaTimes /></Button>}
            </div></td>
          </tr>;
        })}</tbody>
      </DataTableShell>

      <AdminDialog onClose={() => setDetailId(null)} open={Boolean(detailOrder)} title={detailOrder ? `Chi tiết ${detailOrder.code}` : "Chi tiết đơn hàng"}>
        {detailOrder && <div className="hs-manage-orders__detail"><div className="hs-manage-orders__detail-summary"><div><span>Khách hàng</span><strong>{detailOrder.customerName || "Khách tại quầy"}</strong></div><div><span>Hình thức</span><strong>{fulfillmentLabel(detailOrder)}</strong></div><div><span>Trạng thái</span><StatusBadge status={ORDER_STATUS_VIEW[detailOrder.status].status}>{ORDER_STATUS_VIEW[detailOrder.status].label}</StatusBadge>{detailOrder.fulfillmentStatus === "exception" && <StatusBadge status="danger">{fulfillmentStatusText.exception}</StatusBadge>}</div>{detailOrder.paymentMode && <div><span>Cách trả tiền</span><strong>{paymentModeText[detailOrder.paymentMode].label}</strong></div>}{detailOrder.pickupDueAt && <div><span>Hạn đến lấy</span><strong>{formatDate(detailOrder.pickupDueAt)}</strong></div>}</div><Surface><ul>{detailOrder.ordersDetails.map((item) => <li key={item.id}><div><strong>{item.productName}</strong><span>{item.choices.length > 0 && `${choiceText(item.choices)} · `}{item.quantity} × {formatMoney(item.priceAtOrder)}</span></div><strong>{formatMoney(item.totalPrice)}</strong></li>)}</ul><dl><div><dt>Tạm tính</dt><dd>{formatMoney(detailOrder.subtotalAmount)}</dd></div><div><dt>Giảm giá</dt><dd>{formatMoney(detailOrder.discountAmount)}</dd></div><div><dt>Phí giao hàng</dt><dd>{formatMoney(detailOrder.shippingFee)}</dd></div><div><dt>Tổng cộng</dt><dd>{formatMoney(detailOrder.totalPrice)}</dd></div></dl></Surface>
          <OrderMoney canRefund={Boolean(adminInfo && isShopWideRole(adminInfo.role))} key={detailOrder.id} onChanged={refresh}
            onReport={() => { setDetailId(null); openStep(detailOrder, "exception"); }} order={detailOrder} /></div>}
      </AdminDialog>

      {step && <OrderStepDialog action={step.action} key={`${step.order.id}:${step.action}`} onClose={() => setStep(null)} onStale={showStale} order={step.order} />}
    </section>
  );
};

export default ManageOrders;
