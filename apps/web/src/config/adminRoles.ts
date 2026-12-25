/** Roles that have a screen in the back office. */
export const ADMIN_ROLE_LABELS = {
  SUPER_ADMIN: "Quản trị hệ thống",
  STORE_OWNER: "Chủ shop",
  BRANCH_MANAGER: "Quản lý chi nhánh",
  SALES_STAFF: "Nhân viên bán hàng",
  INVENTORY_STAFF: "Nhân viên kho",
} as const;
export type AdminRole = keyof typeof ADMIN_ROLE_LABELS;
export const ADMIN_ROLES = Object.keys(ADMIN_ROLE_LABELS) as AdminRole[];
/** Roles that run the whole shop instead of one branch. */
export const SHOP_WIDE_ROLES: readonly AdminRole[] = ["SUPER_ADMIN", "STORE_OWNER"];

export const isAdminRole = (value: string): value is AdminRole => (ADMIN_ROLES as readonly string[]).includes(value);
/** Mirrors `inventory.manage.branch` of the API: a seller reads stock and cannot change it. */
export const canChangeStock = (value: string): boolean => isAdminRole(value) && value !== "SALES_STAFF";
export const isShopWideRole = (value: string): boolean => (SHOP_WIDE_ROLES as readonly string[]).includes(value);
