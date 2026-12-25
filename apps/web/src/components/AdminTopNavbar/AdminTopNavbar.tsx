import { FaBars, FaHome, FaMoon, FaSignOutAlt, FaSun, FaUser } from "react-icons/fa";
import { useNavigate } from "react-router-dom";

import { useShop } from "../../providers/ShopProvider";
import { useAppDispatch } from "../../store/hooks";
import { logoutAdmin } from "../../store/slices/adminSlice";
import type { AdminSession } from "../../types/auth";
import "./AdminTopNavbar.scss";
import NotificationInbox from "../NotificationInbox/NotificationInbox";
import { ADMIN_ROLE_LABELS, isAdminRole } from "../../config/adminRoles";

type AdminTopNavbarProps = {
  adminInfo: AdminSession;
  onToggleSidebar: () => void;
  onToggleTheme: () => void;
  pageTitle: string;
  theme: "light" | "dark";
};

const AdminTopNavbar = ({ adminInfo, onToggleSidebar, onToggleTheme, pageTitle, theme }: AdminTopNavbarProps) => {
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const { name, isHappyshop, storefront } = useShop();
  const displayName = adminInfo.username || adminInfo.email || "Admin";
  const roleLabel = isAdminRole(adminInfo.role) ? ADMIN_ROLE_LABELS[adminInfo.role] : adminInfo.role;

  const handleLogout = () => {
    dispatch(logoutAdmin());
    navigate("/admin/login");
  };

  return (
    <header className="hs-admin-topbar">
      <div className="hs-admin-topbar__context">
        <button aria-controls="admin-sidebar" aria-label="Mở hoặc thu gọn menu quản trị" onClick={onToggleSidebar} type="button"><FaBars /></button>
        <div>{isHappyshop ? <p>HappyShop Operations</p> : <p className="is-shop">{name}</p>}<h1>{pageTitle}</h1></div>
      </div>
      <div className="hs-admin-topbar__actions">
        <NotificationInbox key={adminInfo.accountId} scope="admin" />
        <button aria-label={theme === "light" ? "Chuyển sang giao diện tối" : "Chuyển sang giao diện sáng"} onClick={onToggleTheme} type="button">
          {theme === "light" ? <FaMoon /> : <FaSun />}
        </button>
        <details className="hs-admin-user-menu">
          <summary aria-label={`Tài khoản ${displayName}`}>
            <span><FaUser aria-hidden="true" /></span>
            <div><strong>{displayName}</strong><small>{roleLabel}</small></div>
          </summary>
          <div>
            {isHappyshop && <button onClick={() => navigate("/")} type="button"><FaHome /> Về cửa hàng</button>}
            {storefront && <a href={storefront}><FaHome aria-hidden="true" /> Về cửa hàng</a>}
            <button className="is-danger" onClick={handleLogout} type="button"><FaSignOutAlt /> Đăng xuất</button>
          </div>
        </details>
      </div>
    </header>
  );
};

export default AdminTopNavbar;
