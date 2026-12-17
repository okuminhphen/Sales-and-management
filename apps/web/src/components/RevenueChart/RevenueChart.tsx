import { useMemo } from "react";
import {
  Chart as ChartJS,
  CategoryScale,
  Filler,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  Title,
  Tooltip,
  type ChartData,
  type ChartOptions,
} from "chart.js";
import { Line } from "react-chartjs-2";

import { FeedbackState, Surface } from "../ui";
import { parseV2Money } from "../../services/database-v2.contract";
import type { OrderDto } from "../../types/order";
import { reportingMonth } from "../../utils/reportingMonth";
import "../AdminCharts.scss";

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Title, Tooltip, Legend, Filler);

type RevenueChartProps = { orders: OrderDto[] };
export type RevenuePoint = { label: string; value: number };
const MONEY_SCALE = 10_000n;

export const buildRevenueSeries = (orders: readonly OrderDto[], now = new Date()): RevenuePoint[] => {
  const points: RevenuePoint[] = [];
  const values = new Map<number, bigint>();
  const current = reportingMonth(now);
  if (current === null) return [];
  for (let offset = 11; offset >= 0; offset -= 1) {
    const key = current - offset;
    values.set(key, 0n);
    points.push({ label: `Tháng ${key % 12 + 1}/${Math.floor(key / 12)}`, value: 0 });
  }
  orders.filter((order) => order.status === "COMPLETED").forEach((order) => {
    const date = new Date(order.orderDate);
    const money = parseV2Money(order.totalPrice);
    if (Number.isNaN(date.getTime()) || !money) return;
    const key = reportingMonth(date);
    if (key !== null && values.has(key)) values.set(key, (values.get(key) ?? 0n) + BigInt(money.replace(".", "")));
  });
  return points.map((point, index) => {
    const key = [...values.keys()][index];
    const wholeVnd = (values.get(key) ?? 0n) / MONEY_SCALE;
    return { ...point, value: wholeVnd > BigInt(Number.MAX_SAFE_INTEGER) ? Number.MAX_SAFE_INTEGER : Number(wholeVnd) };
  });
};

const RevenueChart = ({ orders }: RevenueChartProps) => {
  const points = useMemo(() => buildRevenueSeries(orders), [orders]);
  const hasRevenue = points.some((point) => point.value > 0);
  const data = useMemo<ChartData<"line", number[], string>>(() => ({
    labels: points.map((point) => point.label),
    datasets: [{ label: "Doanh thu", data: points.map((point) => point.value), borderColor: "#8a5a16", backgroundColor: "rgb(138 90 22 / 12%)", fill: true, tension: .35, pointRadius: 3, pointHoverRadius: 5 }],
  }), [points]);
  const options: ChartOptions<"line"> = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { display: false }, title: { display: false }, tooltip: { callbacks: { label: (context) => `Doanh thu: ${Number(context.parsed.y ?? 0).toLocaleString("vi-VN")} ₫` } } },
    scales: { y: { beginAtZero: true, ticks: { callback: (value) => `${Number(value).toLocaleString("vi-VN")} ₫` } }, x: { grid: { display: false } } },
  };

  return (
    <Surface as="article" className="hs-chart-panel" elevation="raised">
      <header><div><p>12 tháng gần nhất</p><h3>Doanh thu hoàn tất</h3></div></header>
      {!hasRevenue ? <FeedbackState headingLevel={4} message="Chưa có đơn hoàn tất trong giai đoạn này." state="empty" title="Chưa có doanh thu" /> : <div aria-label="Biểu đồ doanh thu hoàn tất trong 12 tháng" className="hs-chart-panel__canvas" role="img"><Line data={data} options={options} /></div>}
      <details className="hs-chart-panel__summary"><summary>Xem dữ liệu doanh thu dạng văn bản</summary><ul>{points.map((point) => <li key={point.label}><span>{point.label}</span><strong>{point.value.toLocaleString("vi-VN")} ₫</strong></li>)}</ul></details>
    </Surface>
  );
};

export default RevenueChart;
