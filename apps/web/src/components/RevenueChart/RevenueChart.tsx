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
import type { SalesPeriod } from "../../services/salesReportService";
import { monthLabel } from "../../utils/vietnamDay";
import "../AdminCharts.scss";

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Title, Tooltip, Legend, Filler);

type RevenueChartProps = { periods: SalesPeriod[] };
export type RevenuePoint = { label: string; value: number };
const MONEY_SCALE = 10_000n;

/** Whole dong, because the chart draws numbers. The exact sum stays in the report. */
export const revenuePoints = (periods: readonly SalesPeriod[]): RevenuePoint[] => periods.map(({ start, sales }) => {
  const whole = BigInt((parseV2Money(sales) ?? "0.0000").replace(".", "")) / MONEY_SCALE;
  return { label: monthLabel(start), value: whole > BigInt(Number.MAX_SAFE_INTEGER) ? Number.MAX_SAFE_INTEGER : Number(whole) };
});

// Chart.js draws into a canvas, so resolve CSS variables when it paints.
const chartColor = (token: string) => getComputedStyle(document.documentElement).getPropertyValue(token).trim();

const RevenueChart = ({ periods }: RevenueChartProps) => {
  const points = useMemo(() => revenuePoints(periods), [periods]);
  const hasRevenue = points.some((point) => point.value > 0);
  const data = useMemo<ChartData<"line", number[], string>>(() => ({
    labels: points.map((point) => point.label),
    datasets: [{ label: "Doanh thu", data: points.map((point) => point.value), borderColor: () => chartColor("--hs-color-signal"), backgroundColor: () => chartColor("--hs-color-brand-subtle"), fill: true, tension: .35, pointRadius: 3, pointHoverRadius: 5 }],
  }), [points]);
  const options: ChartOptions<"line"> = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { display: false }, title: { display: false }, tooltip: { callbacks: { label: (context) => `Doanh thu: ${Number(context.parsed.y ?? 0).toLocaleString("vi-VN")} ₫` } } },
    scales: {
      y: {
        beginAtZero: true,
        grid: { color: () => chartColor("--hs-color-border") },
        ticks: { color: () => chartColor("--hs-color-ink-muted"), callback: (value) => `${Number(value).toLocaleString("vi-VN")} ₫` },
      },
      x: { grid: { display: false }, ticks: { color: () => chartColor("--hs-color-ink-muted") } },
    },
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
