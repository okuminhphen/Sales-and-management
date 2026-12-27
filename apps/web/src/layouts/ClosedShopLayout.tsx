import { sameLogin } from "../config/session";
import { useState } from "react";
import { Link, Outlet } from "react-router-dom";
import { toast } from "react-toastify";

import ShopBrand from "../components/storefront/ShopBrand/ShopBrand";
import { Button } from "../components/ui";
import { shopKey } from "../config/shop";
import { logoutUser } from "../services/userService";
import { useAppDispatch, useAppSelector } from "../store/hooks";
import { logout } from "../store/slices/userSlice";
import "./ClosedShopLayout.scss";

/** The frame of a shop that closed: its name and the way out, with nothing to buy. */
const ClosedShopLayout = () => {
  const signedIn = useAppSelector((state) => state.user.isAuthenticated);
  const dispatch = useAppDispatch();
  const [leaving, setLeaving] = useState(false);

  const leave = async () => {
    const token = sessionStorage.getItem(shopKey("token"));
    const sameSession = () => sameLogin(sessionStorage.getItem(shopKey("token")), token);
    setLeaving(true);
    try {
      await logoutUser();
      if (sameSession()) dispatch(logout());
    } catch {
      if (sameSession()) toast.error("Không thể đăng xuất. Vui lòng thử lại.");
    } finally { setLeaving(false); }
  };

  return (
    <div className="hs-closed-shop">
      <header className="hs-closed-shop__header">
        <Link className="hs-closed-shop__brand" to="/"><ShopBrand /></Link>
        {signedIn && <Button loading={leaving} onClick={() => void leave()} size="sm" variant="ghost">Đăng xuất</Button>}
      </header>
      <main className="hs-closed-shop__main"><Outlet /></main>
    </div>
  );
};

export default ClosedShopLayout;
