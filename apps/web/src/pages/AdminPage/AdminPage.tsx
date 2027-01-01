import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";

import { useShop } from "../../providers/ShopProvider";
import { shopBase } from "../../config/shop";
import { AdminCommandPalette } from "../../components/admin/AdminCommandPalette";
import AdminLeftNavbar from "../../components/AdminLeftNavbar/AdminLeftNavbar";
import {
  getAdminNavigation,
  isAdminTabAllowed,
  isAdminRole,
  isShopWideRole,
  type AdminRole,
  type AdminTab,
} from "../../components/AdminShell/adminNavigation";
import AdminTopNavbar from "../../components/AdminTopNavbar/AdminTopNavbar";
import { Button, FeedbackState } from "../../components/ui";
import { usePolledCount } from "../../hooks/usePolledCount";
import { salesReport, type SalesReport as SalesReportData } from "../../services/salesReportService";
import { getShopInboxCount } from "../../services/shopInboxService";
import { shopOrders, type ShopOrderPage } from "../../services/shopOrdersService";
import { shopProducts } from "../../services/shopProductService";
import { useAppSelector } from "../../store/hooks";
import { addMonths, monthStart, vietnamToday } from "../../utils/vietnamDay";
import { buildDashboardMetrics } from "./dashboard-mappers";
import "./AdminPage.scss";

const DashboardView = lazy(() => import("./DashboardView"));
const Products = lazy(() => import("../../components/ManageProducts/Products"));
const ManageOrders = lazy(() => import("../../components/ManageOrders/ManageOrders"));
const ShopInboxPage = lazy(() => import("../ShopInboxPage/ShopInboxPage"));
const SalesReport = lazy(() => import("../SalesReportPage/SalesReport"));
const ManageBanners = lazy(() => import("../../components/ManageBanners/ManageBanners"));
const PaymentSettings = lazy(() => import("../../components/PaymentSettings/PaymentSettings"));
const Voucher = lazy(() => import("../VoucherPage/Voucher"));
const BranchManager = lazy(() => import("../BranchManagerPage/BranchManager"));
const BranchDetail = lazy(() => import("../BranchDetail/BranchDetail"));
const Category = lazy(() => import("../CategoryPage/Category"));
const InventoryPage = lazy(() => import("../InventoryPage/InventoryPage"));
const StockRequestPage = lazy(() => import("../StockRequestPage/StockRequestPage"));
const StockRequestCreatePage = lazy(() => import("../StockRequestCreatePage/StockRequestCreatePage"));
const StockRequestAdminPage = lazy(() => import("../StockRequestAdminPage/StockRequestAdminPage"));
const TransferReceiptPage = lazy(() => import("../TransferReceiptPage/TransferReceiptPage"));
const RolePage = lazy(() => import("../RolePage/Role"));

const isAdminTab = (value: string | null): value is AdminTab => [
  "dashboard", "products", "inventory", "stock-request", "stock-request-create",
  "stock-request-admin", "transfer-receipt", "orders", "messages", "reports", "banners", "vouchers",
  "branch-manager", "branch-detail", "categorys", "roles", "payments",
].includes(value ?? "");

const AdminPage = () => {
  const navigate = useNavigate();
  const { isHappyshop, storefront } = useShop();
  const [searchParams, setSearchParams] = useSearchParams();
  const { adminInfo } = useAppSelector((state) => state.admin);
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [isCommandOpen, setIsCommandOpen] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">(() =>
    localStorage.getItem("admin_theme") === "light" ? "light" : "dark",
  );

  const role: AdminRole | null = adminInfo && isAdminRole(adminInfo.role) ? adminInfo.role : null;
  const canUseInbox = Boolean(adminInfo && role && isShopWideRole(role));
  const { count: inboxNeedsReply, refresh: refreshInboxCount } = usePolledCount({
    scope: "admin",
    enabled: canUseInbox,
    sessionKey: adminInfo ? `${shopBase}:admin:${adminInfo.accountId}:messages` : "admin:guest:messages",
    fetcher: getShopInboxCount,
  });
  /** The first screen of the role. Only who may see what was sold has a dashboard. */
  const home: AdminTab = role ? getAdminNavigation(role)[0].id : "dashboard";
  const requestedTab = searchParams.get("tab");
  const activeTab: AdminTab = role && isAdminTab(requestedTab) && isAdminTabAllowed(requestedTab, role) ? requestedTab : home;
  const pageTitle = role ? getAdminNavigation(role).find((item) => item.id === activeTab)?.label ?? "Chi tiết vận hành" : "Quản trị";

  const [dashboard, setDashboard] = useState<{ productsOnSale: number; waiting: ShopOrderPage; report: SalesReportData } | null>(null);
  const [dashboardFailed, setDashboardFailed] = useState(false);
  const loadDashboard = useCallback((signal?: AbortSignal) => {
    const month = monthStart(vietnamToday());
    setDashboardFailed(false);
    Promise.all([
      shopProducts.list({ limit: 1 }, signal),
      shopOrders.list({ search: "", page: 1, limit: 5 }, signal),
      salesReport.read({ from: addMonths(month, -11), to: addMonths(month, 1), by: "month" }, signal),
    ]).then(([{ totalItems }, waiting, report]) => { if (!signal?.aborted) setDashboard({ productsOnSale: totalItems, waiting, report }); })
      .catch(() => { if (!signal?.aborted) setDashboardFailed(true); });
  }, []);
  useEffect(() => {
    if (!adminInfo || activeTab !== "dashboard") return;
    const controller = new AbortController();
    loadDashboard(controller.signal);
    return () => controller.abort();
  }, [activeTab, adminInfo, loadDashboard]);

  useLayoutEffect(() => {
    const { dataset } = document.documentElement;
    dataset.adminTheme = theme;
    dataset.bsTheme = theme;
    localStorage.setItem("admin_theme", theme);
    return () => { delete dataset.adminTheme; delete dataset.bsTheme; };
  }, [theme]);

  useEffect(() => {
    const onShortcut = (event: KeyboardEvent) => {
      if (!event.repeat && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        if (document.querySelector('[aria-modal="true"]:not(.hs-cmd-dialog)')) return;
        event.preventDefault();
        setIsCommandOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onShortcut);
    return () => window.removeEventListener("keydown", onShortcut);
  }, []);

  const metrics = useMemo(() => dashboard && buildDashboardMetrics(dashboard.report.periods, dashboard.waiting.needs, dashboard.productsOnSale), [dashboard]);
  const setActiveTab = (tab: AdminTab) => setSearchParams(tab === home ? {} : { tab });
  const toggleSidebar = () => {
    if (window.matchMedia("(max-width: 900px)").matches) setIsMobileOpen((open) => !open);
    else setIsSidebarCollapsed((collapsed) => !collapsed);
  };

  if (!adminInfo || !role) {
    return <FeedbackState state="error" title="Phiên quản trị không hợp lệ" message="Vai trò hiện tại không được hỗ trợ. Vui lòng đăng nhập lại." />;
  }

  const renderTab = () => {
    if (!isAdminTabAllowed(activeTab, role)) {
      return <FeedbackState action={<Button onClick={() => setActiveTab(home)}>Về trang đầu</Button>} state="error" title="Không có quyền truy cập" message="Tài khoản của bạn không được cấp quyền cho chức năng này." />;
    }
    switch (activeTab) {
      case "dashboard":
        if (dashboardFailed) {
          return <FeedbackState action={<Button onClick={() => loadDashboard()}>Thử lại</Button>} state="error" title="Không tải được dashboard" message="Chưa đọc được đơn hàng, doanh số hoặc số sản phẩm đang bán." />;
        }
        if (!dashboard || !metrics) {
          return <FeedbackState state="loading" title="Đang tải dashboard" message="Dữ liệu vận hành đang được tổng hợp." />;
        }
        return <DashboardView metrics={metrics} needs={dashboard.waiting.needs} orders={dashboard.waiting.orders} periods={dashboard.report.periods} />;
      case "products": return <Products />;
      case "inventory": return <InventoryPage />;
      case "orders": return <ManageOrders />;
      case "messages": return <ShopInboxPage onCountSync={refreshInboxCount} />;
      case "reports": return <SalesReport />;
      case "banners": return <ManageBanners />;
      case "payments": return <PaymentSettings />;
      case "vouchers": return <Voucher />;
      case "branch-manager": return <BranchManager setSelectedBranchId={(id: string) => setSelectedBranchId(id)} setActiveTab={(tab: AdminTab) => setActiveTab(tab)} />;
      case "branch-detail": return selectedBranchId ? <BranchDetail branchId={selectedBranchId} /> : <FeedbackState action={<Button onClick={() => setActiveTab("branch-manager")}>Về danh sách chi nhánh</Button>} state="empty" title="Chưa chọn chi nhánh" message="Quay lại danh sách và chọn một chi nhánh để xem chi tiết." />;
      case "categorys": return <Category />;
      case "stock-request": return <StockRequestPage setActiveTab={(tab: AdminTab) => setActiveTab(tab)} />;
      case "stock-request-create": return <StockRequestCreatePage setActiveTab={(tab: AdminTab) => setActiveTab(tab)} />;
      case "stock-request-admin": return <StockRequestAdminPage />;
      case "transfer-receipt": return <TransferReceiptPage />;
      case "roles": return <RolePage />;
    }
  };

  return (
    <div className={`hs-admin-page ${isSidebarCollapsed ? "is-collapsed" : ""}`}>
      <a className="visually-hidden-focusable" href="#admin-content" onClick={() => document.getElementById("admin-content")?.focus()}>Bỏ qua đến nội dung chính</a>
      <AdminLeftNavbar activeTab={activeTab} badges={canUseInbox ? { messages: inboxNeedsReply } : undefined} isMobileOpen={isMobileOpen} isSidebarCollapsed={isSidebarCollapsed} onCloseMobile={() => setIsMobileOpen(false)} onSelect={setActiveTab} role={role} selectedBranchId={selectedBranchId} />
      <div className="hs-admin-page__workspace">
        <AdminTopNavbar
          adminInfo={adminInfo}
          isSidebarCollapsed={isSidebarCollapsed}
          onOpenCommand={() => setIsCommandOpen(true)}
          onToggleSidebar={toggleSidebar}
          onToggleTheme={() => setTheme((value) => value === "light" ? "dark" : "light")}
          pageTitle={pageTitle}
          theme={theme}
        />
        <main className="hs-admin-page__content" id="admin-content" tabIndex={-1}>
          <Suspense fallback={<FeedbackState state="loading" title={`Đang tải ${pageTitle.toLowerCase()}`} message="Giao diện vận hành đang được chuẩn bị." />}>
            {renderTab()}
          </Suspense>
        </main>
      </div>
      <AdminCommandPalette
        activeTab={activeTab}
        isOpen={isCommandOpen}
        onClose={() => setIsCommandOpen(false)}
        onGoStorefront={isHappyshop ? () => navigate("/") : storefront ? () => window.location.assign(storefront) : undefined}
        onSelectTab={setActiveTab}
        onToggleTheme={() => setTheme((value) => value === "light" ? "dark" : "light")}
        role={role}
        theme={theme}
      />
    </div>
  );
};

export default AdminPage;
