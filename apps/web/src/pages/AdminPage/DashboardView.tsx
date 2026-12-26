import { lazy, Suspense } from "react";
import { Box, ClipboardList, DollarSign, Hourglass } from "lucide-react";

import { formatV2Money } from "../../services/database-v2.contract";
import type { SalesPeriod } from "../../services/salesReportService";
import type { OrderNeeds } from "../../services/shopOrdersService";
import type { OrderDto, OrderStatus } from "../../types/order";
import { OrderNeedsPanel } from "../../components/ManageOrders/OrderNeedsPanel";
import { SpotlightCard } from "../../components/motion/SpotlightCard";
import { FeedbackState, StatusBadge, Surface, type UiStatus } from "../../components/ui";
import type { DashboardMetrics } from "./dashboard-mappers";
import "./DashboardView.scss";

const RevenueChart = lazy(() => import("../../components/RevenueChart/RevenueChart"));

const STATUS: Record<OrderStatus, { label: string; status: UiStatus }> = {
  PENDING: { label: "Chờ xác nhận", status: "warning" },
  CONFIRMED: { label: "Đã xác nhận", status: "info" },
  COMPLETED: { label: "Hoàn thành", status: "success" },
  CANCELLED: { label: "Đã hủy", status: "danger" },
};

type DashboardViewProps = { metrics: DashboardMetrics; needs: OrderNeeds; orders: OrderDto[]; periods: SalesPeriod[] };

const changeText = (value: number | null): string => {
  if (value === null) return "Chưa có dữ liệu tháng trước để so sánh";
  if (value === 0) return "Không đổi so với tháng trước";
  return `${value > 0 ? "Tăng" : "Giảm"} ${Math.abs(value).toFixed(1)}% so với tháng trước`;
};
const formatDate = (value: string): string => new Date(value).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
const money = (value: unknown): string => {
  const formatted = formatV2Money(value);
  return formatted ? `${formatted} ₫` : "—";
};

const DashboardView = ({ metrics, needs, orders, periods }: DashboardViewProps) => {
  const cards = [
    { label: "Doanh thu tháng", value: money(metrics.revenue), comparison: changeText(metrics.revenueChange), icon: DollarSign },
    { label: "Sản phẩm đang bán", value: String(metrics.productsCount), comparison: "Khách đang xem được", icon: Box },
    { label: "Đơn đã giao tháng này", value: String(metrics.ordersCount), comparison: changeText(metrics.ordersChange), icon: ClipboardList },
    { label: "Đơn cần xử lý", value: String(metrics.pendingCount), comparison: metrics.pendingCount ? "Xem danh sách Cần xử lý" : "Không có đơn tồn đọng", icon: Hourglass },
  ];

  return (
    <div className="hs-admin-dashboard">
      <header className="hs-admin-dashboard__intro">
        <div><p>Tổng quan vận hành</p><h2>Tình hình kinh doanh</h2></div>
        <span>Doanh thu tính theo ngày khách nhận hàng, giờ Việt Nam</span>
      </header>

      <section aria-label="Chỉ số chính" className="hs-admin-dashboard__kpis">
        {cards.map(({ comparison, icon: Icon, label, value }) => (
          <SpotlightCard className="hs-admin-kpi" key={label}>
            <div className="hs-admin-kpi__icon"><Icon aria-hidden="true" size={17} strokeWidth={1.9} /></div>
            <p>{label}</p><strong>{value}</strong><small>{comparison}</small>
          </SpotlightCard>
        ))}
      </section>

      <Suspense fallback={<FeedbackState state="loading" title="Đang tải biểu đồ" message="Dữ liệu trực quan đang được chuẩn bị." />}>
        <section aria-label="Biểu đồ vận hành" className="hs-admin-dashboard__charts">
          <RevenueChart periods={periods} />
          <OrderNeedsPanel needs={needs} />
        </section>
      </Suspense>

      <Surface as="section" className="hs-admin-dashboard__orders" elevation="raised">
        <div className="hs-admin-dashboard__section-title"><div><p>Đơn hàng</p><h2>Gần đây</h2></div><span>{orders.length} bản ghi mới nhất</span></div>
        {orders.length === 0 ? (
          <FeedbackState state="empty" title="Chưa có đơn hàng gần đây" message="Các đơn mới sẽ xuất hiện tại đây." headingLevel={3} />
        ) : (
          <div aria-label="Bảng đơn hàng gần đây" className="hs-admin-dashboard__table" role="region" tabIndex={0}>
            <table><thead><tr><th>Mã đơn</th><th>Khách hàng</th><th>Ngày đặt</th><th>Tổng tiền</th><th>Trạng thái</th></tr></thead>
              <tbody>{orders.map((order) => { const status = STATUS[order.status]; return (
                <tr key={order.id}><td>{order.code}</td><td>{order.customerName || "Khách hàng"}</td><td>{formatDate(order.orderDate)}</td><td>{money(order.totalPrice)}</td><td><StatusBadge status={status.status}>{status.label}</StatusBadge></td></tr>
              ); })}</tbody></table>
          </div>
        )}
      </Surface>
    </div>
  );
};

export default DashboardView;
