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

export type AdminRole = "SUPER_ADMIN" | "STORE_OWNER" | "BRANCH_MANAGER";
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

const ALL: readonly AdminRole[] = ["SUPER_ADMIN", "STORE_OWNER", "BRANCH_MANAGER"];
/** Operations on the whole shop. */
const SHOP: readonly AdminRole[] = ["SUPER_ADMIN", "STORE_OWNER"];
/** Dictionaries shared by every shop. */
const SUPER: readonly AdminRole[] = ["SUPER_ADMIN"];
const BRANCH: readonly AdminRole[] = ["BRANCH_MANAGER"];

export const ADMIN_NAVIGATION: readonly AdminNavigationItem[] = [
  { id: "dashboard", label: "Tổng quan", icon: FaHome, roles: ALL },
  { id: "products", label: "Sản phẩm", icon: FaBoxes, roles: SHOP },
  { id: "inventory", label: "Tồn kho", icon: FaWarehouse, roles: ALL },
  { id: "stock-request", label: "Yêu cầu tồn kho", icon: FaClipboardCheck, roles: BRANCH },
  { id: "stock-request-admin", label: "Duyệt yêu cầu kho", icon: FaClipboardCheck, roles: SHOP },
  { id: "transfer-receipt", label: "Phiếu chuyển kho", icon: FaExchangeAlt, roles: ALL },
  { id: "orders", label: "Đơn hàng", icon: FaShoppingCart, roles: ALL },
  { id: "banners", label: "Banner", icon: FaImages, roles: SHOP },
  { id: "vouchers", label: "Voucher", icon: FaTicketAlt, roles: SHOP },
  { id: "branch-manager", label: "Chi nhánh", icon: FaBuilding, roles: SHOP },
  { id: "categorys", label: "Danh mục", icon: FaTags, roles: SHOP },
  { id: "sizes", label: "Kích thước", icon: FaRuler, roles: SUPER },
  { id: "roles", label: "Vai trò và quyền", icon: FaUserShield, roles: SUPER },
];

export const getAdminNavigation = (role: AdminRole): AdminNavigationItem[] =>
  ADMIN_NAVIGATION.filter((item) => item.roles.includes(role));

export const isAdminRole = (value: string): value is AdminRole => (ALL as readonly string[]).includes(value);

/** True when the role runs the whole shop instead of one branch. */
export const isShopWideRole = (value: string): boolean => (SHOP as readonly string[]).includes(value);

export const isAdminTabAllowed = (tab: AdminTab, role: AdminRole): boolean => {
  if (tab === "branch-detail") return isShopWideRole(role);
  if (tab === "stock-request-create") return role === "BRANCH_MANAGER";
  return getAdminNavigation(role).some((item) => item.id === tab);
};
