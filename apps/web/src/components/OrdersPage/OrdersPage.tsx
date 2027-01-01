import { useEffect, useMemo, useState } from "react";
import { FiArrowRight, FiPackage } from "react-icons/fi";
import { useNavigate } from "react-router-dom";

import { formatV2Money } from "../../services/database-v2.contract";
import { useAppDispatch, useAppSelector } from "../../store/hooks";
import { fetchOrdersUserThunk } from "../../store/slices/orderSlice";
import type { OrderDto, OrderStatus } from "../../types/order";
import { Button, FeedbackState, StatusBadge, type UiStatus } from "../ui";

import "./OrdersPage.scss";

type OrderFilter = OrderStatus | "ALL";

const FILTERS: OrderFilter[] = ["ALL", "PENDING", "CONFIRMED", "COMPLETED", "CANCELLED"];
const STATUS_PRESENTATION: Record<OrderStatus, { label: string; status: UiStatus }> = {
  PENDING: { label: "Chờ xác nhận", status: "warning" },
  CONFIRMED: { label: "Đã xác nhận", status: "info" },
  COMPLETED: { label: "Đã giao", status: "success" },
  CANCELLED: { label: "Đã hủy", status: "danger" },
};
const FILTER_LABEL: Record<OrderFilter, string> = {
  ALL: "Tất cả",
  PENDING: "Chờ xác nhận",
  CONFIRMED: "Đã xác nhận",
  COMPLETED: "Đã giao",
  CANCELLED: "Đã hủy",
};

const formatPrice = (value: unknown): string => {
  const money = formatV2Money(value);
  return money ? `${money} ₫` : "—";
};

const formatDate = (value?: string): string => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
};

const OrdersPage = () => {
  const [activeFilter, setActiveFilter] = useState<OrderFilter>("ALL");
  const [loaded, setLoaded] = useState(false);
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const { orders, status, error } = useAppSelector((state) => state.orders);

  useEffect(() => {
    let live = true;
    void Promise.resolve(dispatch(fetchOrdersUserThunk())).finally(() => { if (live) setLoaded(true); });
    return () => { live = false; };
  }, [dispatch]);

  const visibleOrders = useMemo(
    () => activeFilter === "ALL" ? orders : orders.filter((order) => order.status === activeFilter),
    [activeFilter, orders],
  );

  return (
    <main className="hs-orders-page">
      <header className="hs-orders-page__header">
        <p className="hs-orders-page__eyebrow">Lịch sử mua sắm</p>
        <h1>Đơn hàng của tôi</h1>
        <p>Theo dõi trạng thái và xem lại chi tiết từng đơn hàng.</p>
      </header>

      <nav aria-label="Lọc đơn hàng theo trạng thái" className="hs-orders-page__filters">
        {FILTERS.map((filter) => {
          const count = filter === "ALL"
            ? orders.length
            : orders.filter((order) => order.status === filter).length;
          return (
            <button
              aria-pressed={activeFilter === filter}
              key={filter}
              onClick={() => setActiveFilter(filter)}
              type="button"
            >
              {FILTER_LABEL[filter]} <span>{count}</span>
            </button>
          );
        })}
      </nav>

      {!loaded ? (
        <FeedbackState state="loading" title="Đang tải đơn hàng" message="Chúng tôi đang lấy lịch sử mua sắm của bạn." />
      ) : error ? (
        <FeedbackState
          action={<Button onClick={() => void dispatch(fetchOrdersUserThunk())} variant="secondary">Thử lại</Button>}
          state="error"
          title="Không tải được đơn hàng"
          message={error}
        />
      ) : visibleOrders.length === 0 ? (
        <FeedbackState state="empty" title="Chưa có đơn hàng" message="Không có đơn hàng nào trong trạng thái này." />
      ) : (
        <section aria-live="polite" className="hs-orders-page__list">
          {visibleOrders.map((order) => (
            <OrderCard key={order.id} onOpen={() => navigate(`/orders/details/${order.id}`)} onPayment={() => navigate(`/payment-status?orderId=${order.id}`)} order={order} />
          ))}
        </section>
      )}
    </main>
  );
};

const OrderCard = ({ order, onOpen, onPayment }: { order: OrderDto; onOpen: () => void; onPayment: () => void }) => {
  const presentation = STATUS_PRESENTATION[order.status];
  const itemCount = order.ordersDetails.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <article className="hs-order-card">
      <div className="hs-order-card__icon" aria-hidden="true"><FiPackage /></div>
      <div className="hs-order-card__main">
        <div className="hs-order-card__title-row">
          <div>
            <p className="hs-order-card__date">{formatDate(order.orderDate)}</p>
            <h2>{order.code}</h2>
          </div>
          <StatusBadge status={presentation.status}>{presentation.label}</StatusBadge>
        </div>
        <dl className="hs-order-card__meta">
          <div><dt>Sản phẩm</dt><dd>{itemCount || order.ordersDetails.length} món</dd></div>
          <div><dt>Hình thức</dt><dd>{order.fulfillmentType === "delivery" ? "Giao hàng" : "Nhận tại cửa hàng"}</dd></div>
          <div><dt>Tổng tiền</dt><dd>{formatPrice(order.totalPrice)}</dd></div>
        </dl>
      </div>
      <div className="hs-order-card__actions">
        <Button aria-label={`Xem đơn ${order.code}`} onClick={onOpen} size="sm" variant="ghost">
          Chi tiết <FiArrowRight aria-hidden="true" />
        </Button>
        {order.channel === "online" && (order.paymentMode ?? "vnpay") === "vnpay" && <Button aria-label={`Kiểm tra thanh toán đơn ${order.code}`} onClick={onPayment} size="sm" variant="ghost">Thanh toán</Button>}
      </div>
    </article>
  );
};

export default OrdersPage;
