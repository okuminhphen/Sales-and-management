import { useEffect, useState } from "react";

import { AdminFormField, AdminPageHeader, DataTableShell } from "../../components/admin/AdminOperations";
import { isShopWideRole } from "../../components/AdminShell/adminNavigation";
import { formatMoney } from "../../components/PaymentPage/checkoutText";
import { Button, Surface } from "../../components/ui";
import { getAllBranches } from "../../services/branchService";
import { salesReport, type SalesQuery, type SalesReport as Report } from "../../services/salesReportService";
import { visitReport, type VisitReport } from "../../services/visitService";
import { useAppSelector } from "../../store/hooks";
import { addDays, addMonths, dayLabel, monthLabel, monthStart, vietnamToday } from "../../utils/vietnamDay";
import "./SalesReport.scss";

const MAX_DAYS = 366;
const periods = [
  { value: "month", label: "Tháng này" }, { value: "last-month", label: "Tháng trước" }, { value: "7", label: "7 ngày gần nhất" },
  { value: "30", label: "30 ngày gần nhất" }, { value: "year", label: "12 tháng gần nhất" }, { value: "custom", label: "Tự chọn ngày" },
] as const;
type Period = (typeof periods)[number]["value"];

const rangeOf = (period: Exclude<Period, "custom">, today: string): SalesQuery => {
  const month = monthStart(today), tomorrow = addDays(today, 1);
  if (period === "month") return { from: month, to: tomorrow, by: "day" };
  if (period === "last-month") return { from: addMonths(month, -1), to: month, by: "day" };
  if (period === "year") return { from: addMonths(month, -11), to: addMonths(month, 1), by: "month" };
  return { from: addDays(tomorrow, -Number(period)), to: tomorrow, by: "day" };
};
const problemOf = (from: string, last: string): string | undefined => {
  if (!from || !last) return "Hãy chọn đủ hai ngày.";
  if (last < from) return "Ngày cuối phải từ ngày đầu trở đi.";
  return addDays(from, MAX_DAYS) <= last ? `Chọn tối đa ${MAX_DAYS} ngày.` : undefined;
};
const countText = (value: number | null): string => (value === null ? "—" : value.toLocaleString("vi-VN"));
const percentText = (report: VisitReport): string =>
  report.orderScope === "branches" || report.abandonmentPercent === null
    ? "—"
    : `${report.abandonmentPercent.toLocaleString("vi-VN")}%`;

/** What the shop handed over, by the day it was handed over. */
const SalesReport = () => {
  const role = useAppSelector((state) => state.admin.adminInfo?.role);
  const seesShop = Boolean(role && isShopWideRole(role));
  const [period, setPeriod] = useState<Period>("month");
  const [own, setOwn] = useState({ from: monthStart(vietnamToday()), last: vietnamToday() });
  const [branchId, setBranchId] = useState("");
  const [branches, setBranches] = useState<{ id: string; name: string }[]>([]);
  const [report, setReport] = useState<Report | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [visits, setVisits] = useState<VisitReport | null>(null);
  const [visitsFailed, setVisitsFailed] = useState(false);
  const [visitsAttempt, setVisitsAttempt] = useState(0);

  const problem = period === "custom" ? problemOf(own.from, own.last) : undefined;
  const { from, to, by } = period === "custom" ? { from: own.from, to: problem ? "" : addDays(own.last, 1), by: "day" as const } : rangeOf(period, vietnamToday());

  useEffect(() => {
    if (!seesShop) return;
    let shown = true;
    // Without the list of branches the numbers of the whole shop are still right.
    getAllBranches().then(({ data }) => { if (shown) setBranches(data.DT.map(({ id, name }) => ({ id, name }))); }, () => undefined);
    return () => { shown = false; };
  }, [seesShop]);

  useEffect(() => {
    if (!to) return;
    const controller = new AbortController();
    setReport(null);
    setFailed(false);
    salesReport.read({ from, to, by, ...(branchId && { branchId }) }, controller.signal)
      .then((read) => { if (!controller.signal.aborted) setReport(read); }, () => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [from, to, by, branchId, attempt]);

  useEffect(() => {
    if (!to) return;
    const controller = new AbortController();
    setVisits(null);
    setVisitsFailed(false);
    visitReport.read({ from, to, by }, controller.signal)
      .then((read) => { if (!controller.signal.aborted) setVisits(read); }, () => { if (!controller.signal.aborted) setVisitsFailed(true); });
    return () => controller.abort();
  }, [from, to, by, visitsAttempt]);

  const rows = report ? [...report.periods].reverse() : [];

  return (
    <section className="hs-sales-report">
      <AdminPageHeader description="Tính theo ngày khách nhận hàng, giờ Việt Nam." eyebrow="Kinh doanh" title="Báo cáo bán hàng" />
      <Surface as="section" aria-label="Chọn kỳ báo cáo" className="hs-sales-report__filters">
        <AdminFormField label="Kỳ xem" name="period" onChange={(event) => setPeriod(event.target.value as Period)} options={periods} type="select" value={period} />
        {period === "custom" && <>
          <AdminFormField label="Từ ngày" name="from" onChange={(event) => setOwn({ ...own, from: event.target.value })} type="date" value={own.from} />
          <AdminFormField error={problem} label="Đến hết ngày" name="last" onChange={(event) => setOwn({ ...own, last: event.target.value })} type="date" value={own.last} />
        </>}
        {seesShop && branches.length > 1 && <AdminFormField label="Chi nhánh" name="branchId" onChange={(event) => setBranchId(event.target.value)} type="select" value={branchId}
          options={[{ value: "", label: "Cả cửa hàng" }, ...branches.map(({ id, name }) => ({ value: id, label: name }))]} />}
      </Surface>
      {!problem && <>
        {report && <section aria-label="Tổng của kỳ" className="hs-sales-report__totals">
          <Surface as="article"><p>Doanh số</p><strong>{formatMoney(report.sales)}</strong></Surface>
          <Surface as="article"><p>Đơn đã giao</p><strong>{report.orders}</strong></Surface>
          <Surface as="article"><p>Tiền đã hoàn</p><strong>{formatMoney(report.refunds)}</strong></Surface>
        </section>}
        <DataTableShell caption={by === "month" ? "Từng tháng" : "Từng ngày"} error={failed ? "Chưa đọc được báo cáo của kỳ này." : null} loading={!report && !failed} onRetry={() => setAttempt((value) => value + 1)}>
          <thead><tr><th scope="col">{by === "month" ? "Tháng" : "Ngày"}</th><th scope="col">Doanh số</th><th scope="col">Đơn đã giao</th><th scope="col">Tiền đã hoàn</th></tr></thead>
          <tbody>{rows.map(({ start, sales, orders, refunds }) => <tr key={start}>
            <th scope="row">{report?.by === "month" ? monthLabel(start) : dayLabel(start)}</th><td>{formatMoney(sales)}</td><td>{orders}</td><td>{formatMoney(refunds)}</td>
          </tr>)}</tbody>
        </DataTableShell>
        <section aria-labelledby="hs-sales-visits-title" className="hs-sales-report__visits">
          <h3 id="hs-sales-visits-title">Khách vào shop</h3>
          {branchId && <p className="hs-sales-report__note">Đang lọc doanh số theo một chi nhánh; số lượt khách vẫn tính cho cả cửa hàng.</p>}
          {visitsFailed ? (
            <div className="hs-sales-report__visits-error" role="alert">
              <p className="hs-sales-report__note">Chưa đọc được số liệu lượt khách của kỳ này.</p>
              <Button aria-label="Thử lại lượt khách" onClick={() => setVisitsAttempt((value) => value + 1)} size="sm" variant="secondary">Thử lại</Button>
            </div>
          ) : !visits ? (
            <p className="hs-sales-report__note" role="status">Đang tải lượt khách…</p>
          ) : (
            <>
              <p className="hs-sales-report__note">
                {visits.firstRecordedOn ? `Bắt đầu ghi từ ${dayLabel(visits.firstRecordedOn)}.` : "Chưa có dữ liệu lượt khách."}
              </p>
              <div className="hs-sales-report__totals">
                <Surface as="article"><p>Lượt vào</p><strong>{countText(visits.visits)}</strong></Surface>
                <Surface as="article"><p>Xem sản phẩm</p><strong>{countText(visits.productViews)}</strong></Surface>
                <Surface as="article"><p>Mở trang đặt hàng</p><strong>{countText(visits.checkouts)}</strong></Surface>
                <Surface as="article"><p>Đơn online</p><strong>{countText(visits.onlineOrders)}</strong></Surface>
                <Surface as="article"><p>Tỷ lệ bỏ đặt hàng</p><strong>{percentText(visits)}</strong></Surface>
              </div>
              {visits.orderScope === "branches" && (
                <p className="hs-sales-report__note">Đơn online chỉ tính chi nhánh của bạn nên không tính tỷ lệ.</p>
              )}
              <p className="hs-sales-report__note">Một người mở nhiều tab được tính nhiều lượt, gồm cả lượt của bạn.</p>
            </>
          )}
        </section>
      </>}
      <p className="hs-sales-report__note">Doanh số là tổng tiền của các đơn đã giao, chưa trừ tiền hoàn. Đây không phải lợi nhuận.</p>
    </section>
  );
};

export default SalesReport;
