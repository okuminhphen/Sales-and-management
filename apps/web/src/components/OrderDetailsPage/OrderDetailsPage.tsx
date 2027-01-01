import { useEffect, useState } from "react";
import { FiArrowLeft, FiImage, FiMapPin, FiPackage } from "react-icons/fi";
import { useNavigate, useParams } from "react-router-dom";

import { BACKEND_URL } from "../../config/constants";
import { formatV2Money, parseV2EntityId } from "../../services/database-v2.contract";
import { choiceText } from "../../utils/choices";
import { fulfillmentStatusText } from "../../utils/fulfillmentText";
import { useAppDispatch, useAppSelector } from "../../store/hooks";
import { paymentModeText } from "../PaymentPage/checkoutText";
import { fetchOrderDetailThunk } from "../../store/slices/orderSlice";
import type { OrderStatus } from "../../types/order";
import type { V2FulfillmentType } from "../../types/order-v2";
import { Button, FeedbackState, StatusBadge, Surface, type UiStatus } from "../ui";
import PickupLocation from "./PickupLocation";

import "./OrderDetailsPage.scss";

const ORDER_STATUS: Record<OrderStatus, { label: string; status: UiStatus }> = {
  PENDING: { label: "Chờ xác nhận", status: "warning" },
  CONFIRMED: { label: "Đã xác nhận", status: "info" },
  COMPLETED: { label: "Đã hoàn tất", status: "success" },
  CANCELLED: { label: "Đã hủy", status: "danger" },
};
const FULFILLMENT_TYPE: Record<V2FulfillmentType, string> = {
  delivery: "Giao hàng",
  store_pickup: "Nhận tại cửa hàng",
  carry_out: "Nhận trực tiếp tại quầy",
};

const formatPrice = (value: unknown): string => {
  const money = formatV2Money(value);
  return money ? `${money} ₫` : "—";
};
const formatDate = (value: string): string => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
};
const resolveImageUrl = (url?: string): string | null => {
  if (!url?.trim()) return null;
  return url.startsWith("/") ? `${BACKEND_URL}${url}` : url;
};

const OrderDetailsPage = () => {
  const { orderId } = useParams();
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const [failedImages, setFailedImages] = useState<string[]>([]);
  const [settledId, setSettledId] = useState<string | null>(null);
  const { orders, status, error } = useAppSelector((state) => state.orders);
  const validOrderId = parseV2EntityId(orderId);
  const order = validOrderId ? orders.find((item) => item.id === validOrderId) ?? null : null;

  useEffect(() => {
    if (!validOrderId) return;
    let live = true;
    void Promise.resolve(dispatch(fetchOrderDetailThunk(validOrderId))).finally(() => { if (live) setSettledId(validOrderId); });
    return () => { live = false; };
  }, [dispatch, validOrderId]);

  if (!order && (status === "loading" || (validOrderId && settledId !== validOrderId))) {
    return <FeedbackState state="loading" title="Đang tải chi tiết đơn" message="Thông tin đơn hàng đang được chuẩn bị." />;
  }
  if (validOrderId && !order && status === "failed") {
    return <FeedbackState state="error" title="Chưa tải được chi tiết đơn hàng" message={error || "Vui lòng kiểm tra kết nối và thử lại."}
      action={<Button onClick={() => void dispatch(fetchOrderDetailThunk(validOrderId))}>Thử tải lại đơn hàng</Button>} />;
  }
  if (!validOrderId || !order) {
    return <FeedbackState state="error" title="Không tìm thấy đơn hàng" message={error || "Đơn hàng này không tồn tại hoặc bạn không có quyền truy cập."} />;
  }

  const orderStatus = ORDER_STATUS[order.status];
  const stopped = order.fulfillmentStatus === "exception";

  return (
    <div className="hs-order-detail">
      {status === "failed" && <FeedbackState state="error" title="Chưa cập nhật được đơn hàng"
        message="Đang hiển thị chi tiết từ lần tải trước. Vui lòng tải lại để xem trạng thái mới nhất."
        action={<Button onClick={() => void dispatch(fetchOrderDetailThunk(validOrderId!))}>Thử tải lại đơn hàng</Button>} />}
      <header className="hs-order-detail__header">
        <Button onClick={() => navigate(order.customerId ? `/orders/user/${order.customerId}` : "/")} size="sm" variant="ghost"><FiArrowLeft aria-hidden="true" /> Quay lại</Button>
        <div>
          <p className="hs-order-detail__eyebrow">Chi tiết đơn hàng</p>
          <h1>Đơn hàng {order.code}</h1>
          <p>Đặt lúc {formatDate(order.orderDate)}</p>
        </div>
        <StatusBadge status={orderStatus.status}>{orderStatus.label}</StatusBadge>
      </header>

      <div className="hs-order-detail__layout">
        <div className="hs-order-detail__content">
          <Surface as="section" className="hs-order-detail__section" elevation="raised">
            <div className="hs-order-detail__section-title"><FiPackage aria-hidden="true" /><h2>Sản phẩm</h2></div>
            <div className="hs-order-detail__items">
              {order.ordersDetails.map((item) => {
                const imageUrl = resolveImageUrl(item.productImage?.[0]?.url);
                return (
                  <article className="hs-order-item" key={item.id}>
                    {imageUrl && !failedImages.includes(imageUrl) ? (
                      <img width="96" height="96" loading="lazy" alt={item.productName} src={imageUrl} onError={() => setFailedImages(current => [...current, imageUrl])} />
                    ) : (
                      <div aria-label="Không có ảnh sản phẩm" className="hs-order-item__image-placeholder" role="img"><FiImage aria-hidden="true" /></div>
                    )}
                    <div className="hs-order-item__info">
                      <h3>{item.productName}</h3>
                      {item.choices.length > 0 && <p>{choiceText(item.choices)}</p>}
                      <p>{formatPrice(item.priceAtOrder)} × {item.quantity}</p>
                      {formatV2Money(item.discountAmount) !== "0" && <p className="hs-order-item__discount">Giảm {formatPrice(item.discountAmount)}</p>}
                    </div>
                    <strong>{formatPrice(item.totalPrice)}</strong>
                  </article>
                );
              })}
            </div>
          </Surface>

          <Surface as="section" className="hs-order-detail__section" elevation="raised">
            <div className="hs-order-detail__section-title"><FiMapPin aria-hidden="true" /><h2>Nhận hàng</h2></div>
            <dl className="hs-order-detail__facts">
              <div><dt>Người nhận</dt><dd>{order.customerName || "—"}</dd></div>
              <div><dt>Số điện thoại</dt><dd>{order.customerPhone || "—"}</dd></div>
              <div><dt>Hình thức</dt><dd>{FULFILLMENT_TYPE[order.fulfillmentType]}</dd></div>
              <div><dt>Trạng thái</dt><dd>{fulfillmentStatusText[order.fulfillmentStatus]}</dd></div>
              <div><dt>{order.fulfillmentType === "store_pickup" ? "Điểm nhận hàng" : "Chi nhánh xử lý"}</dt><dd>{order.fulfillmentType === "store_pickup" ? <PickupLocation key={order.branchId} branchId={order.branchId} /> : `#${order.branchId}`}</dd></div>
              {order.status === "CONFIRMED" && !stopped && order.pickupDueAt && <div><dt>Đến lấy trước</dt><dd>{formatDate(order.pickupDueAt)}</dd></div>}
              {order.shipment && <div><dt>Vận chuyển</dt><dd>{order.shipment.provider}{order.shipment.trackingNumber ? ` · ${order.shipment.trackingNumber}` : ""}</dd></div>}
            </dl>
          </Surface>
        </div>

        <Surface as="aside" className="hs-order-detail__summary" elevation="raised">
          <p className="hs-order-detail__eyebrow">Thanh toán</p>
          <h2>Tổng quan</h2>
          <dl>
            <div><dt>Tạm tính</dt><dd>{formatPrice(order.subtotalAmount)}</dd></div>
            <div><dt>Giảm giá</dt><dd>− {formatPrice(order.discountAmount)}</dd></div>
            <div><dt>Phí vận chuyển</dt><dd>{formatPrice(order.shippingFee)}</dd></div>
            <div className="hs-order-detail__total"><dt>Tổng cộng</dt><dd>{formatPrice(order.totalPrice)}</dd></div>
          </dl>
          {order.paymentMode && <p>Cách trả tiền: <strong>{paymentModeText[order.paymentMode].label}</strong></p>}
          {stopped && <p>Cửa hàng đang có vấn đề với đơn này nên bạn chưa thể đến lấy hàng. Cửa hàng sẽ báo lại khi giao tiếp được hoặc khi hoàn tiền.</p>}
          {order.status === "PENDING" && order.paymentMode && order.paymentMode !== "vnpay" && <p>Cửa hàng sẽ xem và xác nhận đơn này.{order.paymentMode === "cash_pickup" && ` Bạn trả ${formatPrice(order.totalPrice)} tại quầy khi đến lấy hàng.`}</p>}
          {order.status === "CONFIRMED" && order.paymentMode === "cash_pickup" && <p>Bạn trả {formatPrice(order.totalPrice)} tại quầy khi đến lấy hàng.</p>}
          {order.channel === "online" && (order.paymentMode ?? "vnpay") === "vnpay" && <Button onClick={() => navigate(`/payment-status?orderId=${order.id}`)} variant="secondary">Kiểm tra thanh toán</Button>}
          {order.status === "PENDING" && <p>Muốn hủy đơn, vui lòng liên hệ hỗ trợ để kiểm tra thanh toán và hàng đã giữ.</p>}
        </Surface>
      </div>
    </div>
  );
};

export default OrderDetailsPage;
