import { useMemo } from "react";
import { ArcElement, Chart as ChartJS, Legend, Tooltip, type ChartData, type ChartOptions } from "chart.js";
import { Pie } from "react-chartjs-2";

import { FeedbackState, Surface } from "../ui";
import type { OrderDto, OrderStatus } from "../../types/order";
import "../AdminCharts.scss";

ChartJS.register(ArcElement, Tooltip, Legend);

type OrderStatusChartProps = { orders: OrderDto[] };
const STATUS: Record<OrderStatus, { color: string; label: string }> = {
  PENDING: { color: "#d97706", label: "Chờ xác nhận" },
  CONFIRMED: { color: "#0284c7", label: "Đã xác nhận" },
  COMPLETED: { color: "#15803d", label: "Hoàn tất" },
  CANCELLED: { color: "#b91c1c", label: "Đã hủy" },
};

export type OrderStatusPoint = { color: string; count: number; label: string; status: OrderStatus };
export const buildOrderStatusSeries = (orders: readonly OrderDto[]): OrderStatusPoint[] =>
  (Object.keys(STATUS) as OrderStatus[]).map((status) => ({ status, ...STATUS[status], count: orders.filter((order) => order.status === status).length }));

const OrderStatusChart = ({ orders }: OrderStatusChartProps) => {
  const points = useMemo(() => buildOrderStatusSeries(orders), [orders]);
  const visible = points.filter((point) => point.count > 0);
  const data = useMemo<ChartData<"pie", number[], string>>(() => ({ labels: visible.map((point) => point.label), datasets: [{ label: "Số đơn", data: visible.map((point) => point.count), backgroundColor: visible.map((point) => point.color), borderColor: "#ffffff", borderWidth: 2 }] }), [visible]);
  const options: ChartOptions<"pie"> = { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "bottom", labels: { padding: 16, usePointStyle: true } }, tooltip: { callbacks: { label: (context) => { const total = context.dataset.data.reduce((sum, value) => sum + value, 0); const count = Number(context.parsed ?? 0); return `${context.label}: ${count} đơn (${total ? ((count / total) * 100).toFixed(1) : 0}%)`; } } } } };

  return (
    <Surface as="article" className="hs-chart-panel" elevation="raised">
      <header><div><p>Phân bổ hiện tại</p><h3>Trạng thái đơn hàng</h3></div></header>
      {visible.length === 0 ? <FeedbackState headingLevel={4} message="Đơn hàng mới sẽ được tổng hợp tại đây." state="empty" title="Chưa có dữ liệu trạng thái" /> : <div aria-label="Biểu đồ phân bổ trạng thái đơn hàng" className="hs-chart-panel__canvas" role="img"><Pie data={data} options={options} /></div>}
      <ul className="hs-chart-panel__legend" aria-label="Tóm tắt trạng thái đơn hàng">{points.map((point) => <li key={point.status}><span><i aria-hidden="true" className={`is-${point.status.toLowerCase()}`} />{point.label}</span><strong>{point.count}</strong></li>)}</ul>
    </Surface>
  );
};

export default OrderStatusChart;
