import type { IconType } from "react-icons";
import {
  FaBoxes,
  FaBuilding,
  FaClipboardCheck,
  FaExchangeAlt,
  FaHome,
  FaImages,
  FaRuler,
  FaShoppingCart,
  FaTags,
  FaTicketAlt,
  FaWarehouse,
  FaUserShield,
} from "react-icons/fa";

export type AdminRole = "SUPER_ADMIN" | "BRANCH_MANAGER";
export type AdminTab =
  | "dashboard"
  | "products"
  | "inventory"
  | "stock-request"
  | "stock-request-create"
  | "stock-request-admin"
  | "transfer-receipt"
  | "orders"
  | "banners"
  | "vouchers"
  | "branch-manager"
  | "branch-detail"
  | "categorys"
  | "sizes"
  | "roles";

export type AdminNavigationItem = {
  icon: IconType;
  id: AdminTab;
  label: string;
  roles: readonly AdminRole[];
};

const BOTH: readonly AdminRole[] = ["SUPER_ADMIN", "BRANCH_MANAGER"];
const SUPER: readonly AdminRole[] = ["SUPER_ADMIN"];
const BRANCH: readonly AdminRole[] = ["BRANCH_MANAGER"];

export const ADMIN_NAVIGATION: readonly AdminNavigationItem[] = [
  { id: "dashboard", label: "Tổng quan", icon: FaHome, roles: BOTH },
  { id: "products", label: "Sản phẩm", icon: FaBoxes, roles: SUPER },
  { id: "inventory", label: "Tồn kho", icon: FaWarehouse, roles: BOTH },
  { id: "stock-request", label: "Yêu cầu tồn kho", icon: FaClipboardCheck, roles: BRANCH },
  { id: "stock-request-admin", label: "Duyệt yêu cầu kho", icon: FaClipboardCheck, roles: SUPER },
  { id: "transfer-receipt", label: "Phiếu chuyển kho", icon: FaExchangeAlt, roles: BOTH },
  { id: "orders", label: "Đơn hàng", icon: FaShoppingCart, roles: BOTH },
  { id: "banners", label: "Banner", icon: FaImages, roles: SUPER },
  { id: "vouchers", label: "Voucher", icon: FaTicketAlt, roles: SUPER },
  { id: "branch-manager", label: "Chi nhánh", icon: FaBuilding, roles: SUPER },
  { id: "categorys", label: "Danh mục", icon: FaTags, roles: SUPER },
  { id: "sizes", label: "Kích thước", icon: FaRuler, roles: SUPER },
  { id: "roles", label: "Vai trò và quyền", icon: FaUserShield, roles: SUPER },
];

export const getAdminNavigation = (role: AdminRole): AdminNavigationItem[] =>
  ADMIN_NAVIGATION.filter((item) => item.roles.includes(role));

export const isAdminTabAllowed = (tab: AdminTab, role: AdminRole): boolean => {
  if (tab === "branch-detail") return role === "SUPER_ADMIN";
  if (tab === "stock-request-create") return role === "BRANCH_MANAGER";
  return getAdminNavigation(role).some((item) => item.id === tab);
};
