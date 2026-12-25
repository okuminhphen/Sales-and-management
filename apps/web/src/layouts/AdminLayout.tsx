import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { Button, FeedbackState } from "../components/ui";
import { managedStoreId } from "../config/shop";
import { ManagedShopProvider } from "../providers/ShopProvider";
import { useAppDispatch, useAppSelector } from "../store/hooks";
import { logoutAdmin } from "../store/slices/adminSlice";

interface AdminLayoutProps {
  children: ReactNode;
  allowedRoles?: string[];
}

const AdminLayout = ({ children, allowedRoles = [] }: AdminLayoutProps) => {
  const location = useLocation();
  const dispatch = useAppDispatch();
  const { isAuthenticated, adminInfo } = useAppSelector((state) => state.admin);

  // chưa login
  if (!isAuthenticated || !adminInfo) {
    return (
      <Navigate to="/admin/login" replace state={{ from: { pathname: location.pathname, search: location.search } }} />
    );
  }

  // check role
  if (allowedRoles.length > 0 && !allowedRoles.includes(adminInfo.role)) {
    // The back office of another shop has no storefront page to fall back to.
    return managedStoreId === null ? <Navigate to="/" replace /> : (
      <FeedbackState state="error" title="Vai trò của bạn chưa có màn hình quản trị" message="Hãy liên hệ chủ cửa hàng nếu bạn cần thêm quyền."
        action={<Button onClick={() => dispatch(logoutAdmin())}>Đăng xuất</Button>} />
    );
  }

  return <ManagedShopProvider>{children}</ManagedShopProvider>;
};

export default AdminLayout;
