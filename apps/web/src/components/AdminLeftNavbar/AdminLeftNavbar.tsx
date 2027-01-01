import { useEffect } from "react";
import { FaTimes, FaPlus, FaStore } from "react-icons/fa";

import {
  getAdminNavigation,
  isShopWideRole,
  type AdminRole,
  type AdminTab,
} from "../AdminShell/adminNavigation";
import { formatCountBadge } from "../../hooks/usePolledCount";
import { useShop } from "../../providers/ShopProvider";
import "./AdminLeftNavbar.scss";

type AdminLeftNavbarProps = {
  activeTab: AdminTab;
  badges?: Partial<Record<AdminTab, number>>;
  isMobileOpen: boolean;
  isSidebarCollapsed: boolean;
  onCloseMobile: () => void;
  onSelect: (tab: AdminTab) => void;
  role: AdminRole;
  selectedBranchId: string | null;
};

const AdminLeftNavbar = ({
  activeTab,
  badges,
  isMobileOpen,
  isSidebarCollapsed: desktopCollapsed,
  onCloseMobile,
  onSelect,
  role,
  selectedBranchId,
}: AdminLeftNavbarProps) => {
  const { name } = useShop();
  const isSidebarCollapsed = desktopCollapsed && !isMobileOpen;
  useEffect(() => {
    if (!isMobileOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCloseMobile();
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [isMobileOpen, onCloseMobile]);

  const items = getAdminNavigation(role);
  const selectTab = (tab: AdminTab) => {
    onSelect(tab);
    onCloseMobile();
  };

  return (
    <>
      {isMobileOpen && <button aria-label="Đóng menu quản trị" className="hs-admin-sidebar__scrim" onClick={onCloseMobile} type="button" />}
      <aside
        aria-label="Điều hướng quản trị"
        className={`hs-admin-sidebar ${isSidebarCollapsed ? "is-collapsed" : ""} ${isMobileOpen ? "is-open" : ""}`}
        id="admin-sidebar"
      >
        <div className="hs-admin-sidebar__brand">
          <span aria-hidden="true">{[...name][0]?.toUpperCase()}</span>
          {!isSidebarCollapsed && <div><strong title={name}>{name}</strong><small>Vận hành</small></div>}
          <button aria-label="Đóng menu" className="hs-admin-sidebar__close" onClick={onCloseMobile} type="button"><FaTimes /></button>
        </div>
        <nav>
          <p>{!isSidebarCollapsed ? "Không gian làm việc" : "Menu"}</p>
          <ul>
            {items.map(({ icon: Icon, id, label }) => {
              const count = badges?.[id] ?? 0;
              const accessibleLabel = count > 0 ? `${label}, ${count} cần trả lời` : label;
              return (
                <li key={id}>
                  <button
                    aria-current={activeTab === id ? "page" : undefined}
                    aria-label={isSidebarCollapsed || count > 0 ? accessibleLabel : undefined}
                    onClick={() => selectTab(id)}
                    title={isSidebarCollapsed ? accessibleLabel : undefined}
                    type="button"
                  >
                    <Icon aria-hidden="true" />
                    {!isSidebarCollapsed && <span>{label}</span>}
                    {count > 0 && <span aria-hidden="true" className="hs-admin-sidebar__badge">{formatCountBadge(count)}</span>}
                  </button>
                </li>
              );
            })}
            {activeTab === "stock-request-create" && (
              <li><button aria-current="page" onClick={() => selectTab("stock-request-create")} type="button" aria-label="Tạo yêu cầu mới" title="Tạo yêu cầu mới"><FaPlus aria-hidden="true" />{!isSidebarCollapsed && <span>Tạo yêu cầu mới</span>}</button></li>
            )}
            {isShopWideRole(role) && selectedBranchId && activeTab === "branch-detail" && (
              <li><button aria-current="page" onClick={() => selectTab("branch-detail")} type="button" aria-label="Chi tiết chi nhánh" title="Chi tiết chi nhánh"><FaStore aria-hidden="true" />{!isSidebarCollapsed && <span>Chi tiết chi nhánh</span>}</button></li>
            )}
          </ul>
        </nav>
      </aside>
    </>
  );
};

export default AdminLeftNavbar;
