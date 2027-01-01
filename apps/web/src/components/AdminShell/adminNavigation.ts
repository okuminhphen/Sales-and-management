import type { IconType } from "react-icons";
import {
  FaBoxes,
  FaBuilding,
  FaChartBar,
  FaClipboardCheck,
  FaComments,
  FaCreditCard,
  FaExchangeAlt,
  FaHome,
  FaImages,
  FaShoppingCart,
  FaTags,
  FaTicketAlt,
  FaWarehouse,
  FaUserShield,
} from "react-icons/fa";

import { ADMIN_ROLES, isShopWideRole, SHOP_WIDE_ROLES as SHOP, type AdminRole } from "../../config/adminRoles";

export { isAdminRole, isShopWideRole, type AdminRole } from "../../config/adminRoles";
export type AdminTab =
  | "dashboard"
  | "products"
  | "inventory"
  | "stock-request"
  | "stock-request-create"
  | "stock-request-admin"
  | "transfer-receipt"
  | "orders"
  | "messages"
  | "reports"
  | "banners"
  | "vouchers"
  | "payments"
  | "branch-manager"
  | "branch-detail"
  | "categorys"
  | "roles";

export type AdminNavigationItem = {
  icon: IconType;
  id: AdminTab;
  label: string;
  roles: readonly AdminRole[];
};

/** Dictionaries shared by every shop. */
const SUPER: readonly AdminRole[] = ["SUPER_ADMIN"];
/** Work at one branch. The API gives these roles the same rights, see STAFF_ROLE_PERMISSIONS there. */
const SALES: readonly AdminRole[] = ["BRANCH_MANAGER", "SALES_STAFF"];
/** Mirrors `report.read` of the API. */
const SEES_SALES: readonly AdminRole[] = [...SHOP, "BRANCH_MANAGER"];
const STOCK: readonly AdminRole[] = ["BRANCH_MANAGER", "INVENTORY_STAFF"];

export const ADMIN_NAVIGATION: readonly AdminNavigationItem[] = [
  { id: "dashboard", label: "Tổng quan", icon: FaHome, roles: SEES_SALES },
  { id: "orders", label: "Đơn hàng", icon: FaShoppingCart, roles: [...SHOP, ...SALES] },
  { id: "messages", label: "Tin nhắn", icon: FaComments, roles: SHOP },
  { id: "reports", label: "Báo cáo", icon: FaChartBar, roles: SEES_SALES },
  { id: "products", label: "Sản phẩm", icon: FaBoxes, roles: SHOP },
  { id: "inventory", label: "Tồn kho", icon: FaWarehouse, roles: ADMIN_ROLES },
  { id: "stock-request", label: "Yêu cầu tồn kho", icon: FaClipboardCheck, roles: STOCK },
  { id: "stock-request-admin", label: "Duyệt yêu cầu kho", icon: FaClipboardCheck, roles: SHOP },
  { id: "transfer-receipt", label: "Phiếu chuyển kho", icon: FaExchangeAlt, roles: [...SHOP, ...STOCK] },
  { id: "banners", label: "Banner", icon: FaImages, roles: SHOP },
  { id: "vouchers", label: "Mã giảm giá", icon: FaTicketAlt, roles: SHOP },
  { id: "payments", label: "Nhận tiền", icon: FaCreditCard, roles: SHOP },
  { id: "branch-manager", label: "Chi nhánh", icon: FaBuilding, roles: SHOP },
  { id: "categorys", label: "Danh mục", icon: FaTags, roles: SHOP },
  { id: "roles", label: "Vai trò và quyền", icon: FaUserShield, roles: SUPER },
];

export const getAdminNavigation = (role: AdminRole): AdminNavigationItem[] =>
  ADMIN_NAVIGATION.filter((item) => item.roles.includes(role));

export const isAdminTabAllowed = (tab: AdminTab, role: AdminRole): boolean => {
  if (tab === "branch-detail") return isShopWideRole(role);
  if (tab === "stock-request-create") return STOCK.includes(role);
  return getAdminNavigation(role).some((item) => item.id === tab);
};
