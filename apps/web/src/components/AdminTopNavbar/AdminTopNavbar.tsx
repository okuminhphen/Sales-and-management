import { useEffect, useRef } from "react";
import { Home, LogOut, Menu, Moon, Search, Store, Sun, User } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { useShop } from "../../providers/ShopProvider";
import { shopBase } from "../../config/shop";
import { storeStudioEnabled } from "../../services/storeStudio";
import { useAppDispatch } from "../../store/hooks";
import { logoutAdmin } from "../../store/slices/adminSlice";
import type { AdminSession } from "../../types/auth";
import "./AdminTopNavbar.scss";
import NotificationInbox from "../NotificationInbox/NotificationInbox";
import { ADMIN_ROLE_LABELS, isAdminRole } from "../../config/adminRoles";

type AdminTopNavbarProps = {
  adminInfo: AdminSession;
  onOpenCommand?: () => void;
  isSidebarCollapsed?: boolean;
  onToggleSidebar: () => void;
  onToggleTheme: () => void;
  pageTitle: string;
  theme: "light" | "dark";
};

const AdminTopNavbar = ({
  adminInfo,
  isSidebarCollapsed = false,
  onOpenCommand,
  onToggleSidebar,
  onToggleTheme,
  pageTitle,
  theme,
}: AdminTopNavbarProps) => {
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const { name, slug, isHappyshop, storefront } = useShop();
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const dismiss = (event: Event) => {
      if (menu.current?.open && !menu.current.contains(event.target as Node)) menu.current.open = false;
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, []);
  const displayName = adminInfo.username || adminInfo.email || "Quản trị";
  const roleLabel = isAdminRole(adminInfo.role) ? ADMIN_ROLE_LABELS[adminInfo.role] : adminInfo.role;

  const handleLogout = () => {
    dispatch(logoutAdmin());
    navigate("/admin/login");
  };

  return (
    <header className="hs-admin-topbar">
      <div className="hs-admin-topbar__context">
        <button aria-controls="admin-sidebar" aria-expanded={!isSidebarCollapsed} aria-label="Mở hoặc thu gọn menu quản trị" onClick={onToggleSidebar} type="button"><Menu size={16} /></button>
        <div>
          <p className="hs-admin-topbar__shop"><strong title={name}>{name}</strong>{slug && <span>/s/{slug}</span>}</p>
          <h1>{pageTitle}</h1>
        </div>
      </div>

      <div className="hs-admin-topbar__actions">
        {onOpenCommand && (
          <button
            aria-label="Mở bảng lệnh nhanh"
            className="hs-admin-topbar__cmd"
            onClick={onOpenCommand}
            type="button"
          >
            <Search aria-hidden="true" size={14} />
            <span>Tìm nhanh</span>
            <kbd>Ctrl K</kbd>
          </button>
        )}
        <NotificationInbox key={adminInfo.accountId} scope="admin" sessionKey={`${shopBase}:admin:${adminInfo.accountId}`} />
        <button aria-label={theme === "light" ? "Chuyển sang giao diện tối" : "Chuyển sang giao diện sáng"} onClick={onToggleTheme} type="button">
          {theme === "light" ? <Moon size={16} /> : <Sun size={16} />}
        </button>
        <details ref={menu} className="hs-admin-user-menu" onKeyDown={(event) => {
          if (event.key === "Escape" && event.currentTarget.open) {
            event.stopPropagation();
            event.currentTarget.open = false;
            event.currentTarget.querySelector("summary")?.focus();
          }
        }}>
          <summary aria-label={`Tài khoản ${displayName}`}>
            <span><User aria-hidden="true" size={15} /></span>
            <div><strong>{displayName}</strong><small>{roleLabel}</small></div>
          </summary>
          <div>
            {isHappyshop && <button onClick={() => navigate("/")} type="button"><Home aria-hidden="true" size={16} /> Về cửa hàng</button>}
            {!isHappyshop && storefront && <a href={storefront}><Home aria-hidden="true" size={16} /> Về cửa hàng</a>}
            {/* The platform admin runs no shop of their own. */}
            {storeStudioEnabled && adminInfo.role !== "SUPER_ADMIN" && <a href="/studio"><Store aria-hidden="true" size={16} /> Đổi cửa hàng</a>}
            <button className="is-danger" onClick={handleLogout} type="button"><LogOut aria-hidden="true" size={16} /> Đăng xuất</button>
          </div>
        </details>
      </div>
    </header>
  );
};

export default AdminTopNavbar;
