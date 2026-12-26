import { choiceText } from "../../utils/choices";
import { fulfillmentStatusText } from "../../utils/fulfillmentText";
import type { OrderDto } from "../../types/order";
import { formatMoney, paymentModeText } from "../PaymentPage/checkoutText";
import { StatusBadge, Surface } from "../ui";
import { OrderMoney } from "./OrderMoney";
import { orderStatusView } from "./orderStatusView";

export const formatDate = (value: string): string => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" });
};

export const fulfillmentLabel = (order: OrderDto, branchName?: string): string => {
  if (order.fulfillmentType === "delivery") return order.shipment?.trackingNumber ? `Giao hàng · ${order.shipment.trackingNumber}` : "Giao hàng";
  const branch = branchName || `#${order.branchId}`;
  if (order.fulfillmentType === "store_pickup") return `Nhận tại chi nhánh ${branch}`;
  return `Tại quầy chi nhánh ${branch}`;
};

type OrderDetailProps = { branchName?: string; canRefund: boolean; onChanged: () => void; onReport: () => void; order: OrderDto };

export const OrderDetail = ({ branchName, canRefund, onChanged, onReport, order }: OrderDetailProps) => {
  const { label, status } = orderStatusView[order.status];
  return (
    <div className="hs-manage-orders__detail">
      <div className="hs-manage-orders__detail-summary">
        <div><span>Khách hàng</span><strong>{order.customerName || "Khách tại quầy"}</strong></div>
        <div><span>Hình thức</span><strong>{fulfillmentLabel(order, branchName)}</strong></div>
        <div><span>Trạng thái</span><StatusBadge status={status}>{label}</StatusBadge>
          {order.fulfillmentStatus === "exception" && <StatusBadge status="danger">{fulfillmentStatusText.exception}</StatusBadge>}</div>
        {order.paymentMode && <div><span>Cách trả tiền</span><strong>{paymentModeText[order.paymentMode].label}</strong></div>}
        {order.pickupDueAt && <div><span>Hạn đến lấy</span><strong>{formatDate(order.pickupDueAt)}</strong></div>}
      </div>
      <Surface>
        <ul>{order.ordersDetails.map((item) => <li key={item.id}>
          <div><strong>{item.productName}</strong><span>{item.choices.length > 0 && `${choiceText(item.choices)} · `}{item.quantity} × {formatMoney(item.priceAtOrder)}</span></div>
          <strong>{formatMoney(item.totalPrice)}</strong>
        </li>)}</ul>
        <dl>
          <div><dt>Tạm tính</dt><dd>{formatMoney(order.subtotalAmount)}</dd></div>
          <div><dt>Giảm giá</dt><dd>{formatMoney(order.discountAmount)}</dd></div>
          <div><dt>Phí giao hàng</dt><dd>{formatMoney(order.shippingFee)}</dd></div>
          <div><dt>Tổng cộng</dt><dd>{formatMoney(order.totalPrice)}</dd></div>
        </dl>
      </Surface>
      <OrderMoney canRefund={canRefund} key={order.id} onChanged={onChanged} onReport={onReport} order={order} />
    </div>
  );
};
