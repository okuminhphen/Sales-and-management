import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";

import AdminLeftNavbar from "../../components/AdminLeftNavbar/AdminLeftNavbar";
import {
  getAdminNavigation,
  isAdminTabAllowed,
  isAdminRole,
  type AdminRole,
  type AdminTab,
} from "../../components/AdminShell/adminNavigation";
import AdminTopNavbar from "../../components/AdminTopNavbar/AdminTopNavbar";
import { Button, FeedbackState } from "../../components/ui";
import { shopProducts } from "../../services/shopProductService";
import { useAppDispatch, useAppSelector } from "../../store/hooks";
import { fetchOrdersThunk } from "../../store/slices/orderSlice";
import { buildDashboardMetrics } from "./dashboard-mappers";
import "./AdminPage.scss";

const DashboardView = lazy(() => import("./DashboardView"));
const Products = lazy(() => import("../../components/ManageProducts/Products"));
const ManageOrders = lazy(() => import("../../components/ManageOrders/ManageOrders"));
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
  "stock-request-admin", "transfer-receipt", "orders", "banners", "vouchers",
  "branch-manager", "branch-detail", "categorys", "roles", "payments",
].includes(value ?? "");

const AdminPage = () => {
  const dispatch = useAppDispatch();
  const [searchParams, setSearchParams] = useSearchParams();
  const { orders, status: orderStatus, error: orderError } = useAppSelector((state) => state.orders);
  const { adminInfo } = useAppSelector((state) => state.admin);
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">(() => localStorage.getItem("admin_theme") === "dark" ? "dark" : "light");

  const role: AdminRole | null = adminInfo && isAdminRole(adminInfo.role) ? adminInfo.role : null;
  /** The first screen of the role. A stock keeper has no dashboard, which is made of orders. */
  const home: AdminTab = role ? getAdminNavigation(role)[0].id : "dashboard";
  const requestedTab = searchParams.get("tab");
  const activeTab: AdminTab = role && isAdminTab(requestedTab) && isAdminTabAllowed(requestedTab, role) ? requestedTab : home;
  const pageTitle = role ? getAdminNavigation(role).find((item) => item.id === activeTab)?.label ?? "Chi tiết vận hành" : "Quản trị";

  const [productsOnSale, setProductsOnSale] = useState<number | null>(null);
  const [productError, setProductError] = useState(false);
  const loadDashboard = useCallback((signal?: AbortSignal) => {
    if (!adminInfo || !role) return;
    setProductError(false);
    shopProducts.list({ limit: 1 }, signal).then(({ totalItems }) => { if (!signal?.aborted) setProductsOnSale(totalItems); })
      .catch(() => { if (!signal?.aborted) setProductError(true); });
    void dispatch(fetchOrdersThunk({ role, branchId: adminInfo.branchId }));
  }, [adminInfo, dispatch, role]);
  useEffect(() => {
    if (activeTab !== "dashboard") return;
    const controller = new AbortController();
    loadDashboard(controller.signal);
    return () => controller.abort();
  }, [activeTab, loadDashboard]);

  useEffect(() => {
    document.documentElement.dataset.adminTheme = theme;
    localStorage.setItem("admin_theme", theme);
    return () => { delete document.documentElement.dataset.adminTheme; };
  }, [theme]);

  const metrics = useMemo(() => buildDashboardMetrics(orders, productsOnSale ?? 0), [orders, productsOnSale]);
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
        if (!productError && !orderError && (productsOnSale === null || (orderStatus === "loading" && orders.length === 0))) {
          return <FeedbackState state="loading" title="Đang tải dashboard" message="Dữ liệu vận hành đang được tổng hợp." />;
        }
        if (productError || orderError) {
          return <FeedbackState action={<Button onClick={() => loadDashboard()}>Thử lại</Button>} state="error" title="Không tải được dashboard" message={orderError || "Không đếm được sản phẩm đang bán."} />;
        }
        return <DashboardView metrics={metrics} orders={orders} />;
      case "products": return <Products />;
      case "inventory": return <InventoryPage />;
      case "orders": return <ManageOrders />;
      case "banners": return <ManageBanners />;
      case "payments": return <PaymentSettings />;
      case "vouchers": return <Voucher />;
      case "branch-manager": return <BranchManager setSelectedBranchId={(id: string) => setSelectedBranchId(id)} setActiveTab={(tab: AdminTab) => setActiveTab(tab)} />;
      case "branch-detail": return selectedBranchId ? <BranchDetail branchId={selectedBranchId} /> : <FeedbackState state="empty" title="Chưa chọn chi nhánh" message="Quay lại danh sách và chọn một chi nhánh để xem chi tiết." />;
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
      <AdminLeftNavbar activeTab={activeTab} isMobileOpen={isMobileOpen} isSidebarCollapsed={isSidebarCollapsed} onCloseMobile={() => setIsMobileOpen(false)} onSelect={setActiveTab} role={role} selectedBranchId={selectedBranchId} />
      <div className="hs-admin-page__workspace">
        <AdminTopNavbar adminInfo={adminInfo} onToggleSidebar={toggleSidebar} onToggleTheme={() => setTheme((value) => value === "light" ? "dark" : "light")} pageTitle={pageTitle} theme={theme} />
        <main className="hs-admin-page__content" id="admin-content">
          <Suspense fallback={<FeedbackState state="loading" title={`Đang tải ${pageTitle.toLowerCase()}`} message="Giao diện vận hành đang được chuẩn bị." />}>
            {renderTab()}
          </Suspense>
        </main>
      </div>
    </div>
  );
};

export default AdminPage;
