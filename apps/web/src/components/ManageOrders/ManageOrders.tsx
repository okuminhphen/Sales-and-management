import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { FaEye, FaSync, FaTimes } from "react-icons/fa";

import {
  AdminDialog,
  AdminFormField,
  AdminPageHeader,
  AdminToolbar,
  ConfirmDialog,
  DataTableShell,
} from "../admin/AdminOperations";
import { Button, StatusBadge, Surface, type UiStatus } from "../ui";
import { isAdminRole, isShopWideRole } from "../AdminShell/adminNavigation";
import { formatV2Money } from "../../services/database-v2.contract";
import { choiceText } from "../../utils/choices";
import { useAppDispatch, useAppSelector } from "../../store/hooks";
import { deleteAdminOrderThunk, fetchOrdersThunk, updateAdminOrderStatusThunk } from "../../store/slices/orderSlice";
import type { OrderDto, OrderStatus } from "../../types/order";
import "./ManageOrdersOperations.scss";

type OrderFilter = "ALL" | OrderStatus;
type OrderStatusView = { label: string; status: UiStatus };

export const ORDER_STATUS_VIEW: Record<OrderStatus, OrderStatusView> = {
  CANCELLED: { label: "Đã hủy", status: "danger" },
  COMPLETED: { label: "Hoàn tất", status: "success" },
  CONFIRMED: { label: "Đã xác nhận", status: "info" },
  PENDING: { label: "Chờ xác nhận", status: "warning" },
};

export const allowedAdminTransitions = (order: Pick<OrderDto, "status">): OrderStatus[] =>
  order.status === "PENDING" ? ["CONFIRMED", "CANCELLED"] : [];

const formatMoney = (value: unknown): string => {
  const money = formatV2Money(value);
  return money ? `${money} ₫` : "—";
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

const mutationMessage = (value: unknown, fallback: string): string => {
  if (typeof value === "string" && value) return value;
  if (value instanceof Error && value.message) return value.message;
  return fallback;
};

const ManageOrders = () => {
  const dispatch = useAppDispatch();
  const adminInfo = useAppSelector((state) => state.admin.adminInfo);
  const { orders, status, error } = useAppSelector((state) => state.orders);
  const [filter, setFilter] = useState<OrderFilter>("ALL");
  const [search, setSearch] = useState("");
  const [detailOrder, setDetailOrder] = useState<OrderDto | null>(null);
  const [transitionOrder, setTransitionOrder] = useState<OrderDto | null>(null);
  const [nextStatus, setNextStatus] = useState<OrderStatus>("CONFIRMED");
  const [cancelOrder, setCancelOrder] = useState<OrderDto | null>(null);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [mutating, setMutating] = useState(false);
  const mutationBusy = useRef(false);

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

  const openTransition = (order: OrderDto) => {
    if (mutationBusy.current) return;
    const transitions = allowedAdminTransitions(order);
    if (transitions.length === 0) return;
    setTransitionOrder(order);
    setNextStatus(transitions[0]);
    setMutationError(null);
  };

  const updateStatus = async () => {
    if (mutationBusy.current || !transitionOrder || !allowedAdminTransitions(transitionOrder).includes(nextStatus)) return;
    mutationBusy.current = true;
    setMutating(true);
    setMutationError(null);
    try {
      await dispatch(updateAdminOrderStatusThunk({ orderId: transitionOrder.id, updatedData: { status: nextStatus } })).unwrap();
      setTransitionOrder(null);
    } catch (updateError) {
      setMutationError(mutationMessage(updateError, "Không thể cập nhật trạng thái đơn hàng."));
    } finally {
      mutationBusy.current = false;
      setMutating(false);
    }
  };

  const cancel = async () => {
    if (!cancelOrder || mutationBusy.current) return;
    mutationBusy.current = true;
    setMutating(true);
    setMutationError(null);
    try {
      await dispatch(deleteAdminOrderThunk(cancelOrder.id)).unwrap();
      setCancelOrder(null);
    } catch (cancelError) {
      setMutationError(mutationMessage(cancelError, "Không thể hủy đơn hàng."));
      setCancelOrder(null);
    } finally {
      mutationBusy.current = false;
      setMutating(false);
    }
  };

  const handleFilter = (event: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    setFilter(event.target.value as OrderFilter);
  };

  return (
    <section className="hs-manage-orders">
      <AdminPageHeader action={<Button onClick={refresh} variant="secondary"><FaSync /> Làm mới</Button>} description="Theo dõi đơn theo phạm vi được cấp quyền và thực hiện các chuyển trạng thái có kiểm soát." eyebrow="Fulfillment" title="Quản lý đơn hàng" />
      {mutationError && <div className="hs-manage-orders__error" role="alert">{mutationError}</div>}
      <AdminToolbar onClear={() => { setSearch(""); setFilter("ALL"); }} onSearchChange={setSearch} resultCount={filtered.length} searchPlaceholder="Mã đơn hoặc khách hàng" searchValue={search}>
        <AdminFormField label="Trạng thái" name="status" onChange={handleFilter} options={statusOptions} type="select" value={filter} />
      </AdminToolbar>
      <DataTableShell caption="Danh sách đơn hàng" empty={filtered.length === 0} error={error} loading={status === "loading"} onRetry={refresh}>
        <thead><tr><th scope="col">Đơn hàng</th><th scope="col">Khách hàng</th><th scope="col">Nhận hàng</th><th scope="col">Tổng tiền</th><th scope="col">Trạng thái</th><th scope="col"><span className="hs-visually-hidden">Thao tác</span></th></tr></thead>
        <tbody>{filtered.map((order) => {
          const statusView = ORDER_STATUS_VIEW[order.status];
          const canTransition = allowedAdminTransitions(order).length > 0;
          return <tr key={order.id}><td><strong>{order.code}</strong><small>{formatDate(order.orderDate)}</small></td><td><span>{order.customerName || "Khách tại quầy"}</span><small>{order.customerPhone || order.customerEmail || "Không có liên hệ"}</small></td><td>{fulfillmentLabel(order)}</td><td><strong>{formatMoney(order.totalPrice)}</strong></td><td><StatusBadge status={statusView.status}>{statusView.label}</StatusBadge></td><td><div className="hs-manage-orders__actions"><Button aria-label={`Xem ${order.code}`} onClick={() => setDetailOrder(order)} size="sm" variant="secondary"><FaEye /></Button>{canTransition && <Button onClick={() => openTransition(order)} size="sm" variant="secondary">Cập nhật</Button>}{order.status === "PENDING" && <Button aria-label={`Hủy ${order.code}`} onClick={() => setCancelOrder(order)} size="sm" variant="danger"><FaTimes /></Button>}</div></td></tr>;
        })}</tbody>
      </DataTableShell>

      <AdminDialog onClose={() => setDetailOrder(null)} open={Boolean(detailOrder)} title={detailOrder ? `Chi tiết ${detailOrder.code}` : "Chi tiết đơn hàng"}>
        {detailOrder && <div className="hs-manage-orders__detail"><div className="hs-manage-orders__detail-summary"><div><span>Khách hàng</span><strong>{detailOrder.customerName || "Khách tại quầy"}</strong></div><div><span>Hình thức</span><strong>{fulfillmentLabel(detailOrder)}</strong></div><div><span>Trạng thái</span><StatusBadge status={ORDER_STATUS_VIEW[detailOrder.status].status}>{ORDER_STATUS_VIEW[detailOrder.status].label}</StatusBadge></div></div><Surface><ul>{detailOrder.ordersDetails.map((item) => <li key={item.id}><div><strong>{item.productName}</strong><span>{item.choices.length > 0 && `${choiceText(item.choices)} · `}{item.quantity} × {formatMoney(item.priceAtOrder)}</span></div><strong>{formatMoney(item.totalPrice)}</strong></li>)}</ul><dl><div><dt>Tạm tính</dt><dd>{formatMoney(detailOrder.subtotalAmount)}</dd></div><div><dt>Giảm giá</dt><dd>{formatMoney(detailOrder.discountAmount)}</dd></div><div><dt>Phí giao hàng</dt><dd>{formatMoney(detailOrder.shippingFee)}</dd></div><div><dt>Tổng cộng</dt><dd>{formatMoney(detailOrder.totalPrice)}</dd></div></dl></Surface></div>}
      </AdminDialog>

      <AdminDialog description="Chỉ các transition được backend cho phép mới xuất hiện." footer={<><Button data-autofocus disabled={mutating} onClick={() => setTransitionOrder(null)} variant="secondary">Hủy</Button><Button loading={mutating} onClick={updateStatus}>Xác nhận</Button></>} onClose={() => !mutating && setTransitionOrder(null)} open={Boolean(transitionOrder)} title="Cập nhật trạng thái đơn">
        {transitionOrder && <div className="hs-manage-orders__transition"><p>Đơn <strong>{transitionOrder.code}</strong> hiện đang ở trạng thái {ORDER_STATUS_VIEW[transitionOrder.status].label}.</p><AdminFormField label="Trạng thái mới" name="nextStatus" onChange={(event) => setNextStatus(event.target.value as OrderStatus)} options={allowedAdminTransitions(transitionOrder).map((value) => ({ label: ORDER_STATUS_VIEW[value].label, value }))} type="select" value={nextStatus} />{mutationError && <div className="hs-manage-orders__error" role="alert">{mutationError}</div>}</div>}
      </AdminDialog>

      <ConfirmDialog confirmLabel="Hủy đơn hàng" description={`Hủy đơn ${cancelOrder?.code ?? "đã chọn"}? Thao tác tạo transition có audit và không xóa bản ghi.`} loading={mutating} onCancel={() => setCancelOrder(null)} onConfirm={cancel} open={Boolean(cancelOrder)} title="Xác nhận hủy đơn" />
    </section>
  );
};

export default ManageOrders;
