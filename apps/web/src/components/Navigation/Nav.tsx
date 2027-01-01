import { sameLogin } from "../../config/session";
import {
  type FormEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  ClipboardList,
  LogOut,
  Menu,
  Search,
  ShoppingBag,
  Store,
  User,
  UserCircle,
  X,
} from "lucide-react";
import { NavLink, useNavigate } from "react-router-dom";
import { toast } from "react-toastify";

import { shopBase, shopKey } from "../../config/shop";
import { useShop } from "../../providers/ShopProvider";
import { logoutUser } from "../../services/userService";
import { useAppDispatch, useAppSelector } from "../../store/hooks";
import { logout } from "../../store/slices/userSlice";
import ShopBrand from "../storefront/ShopBrand/ShopBrand";
import { IconButton } from "../ui";
import "./Nav.scss";
import NotificationInbox from "../NotificationInbox/NotificationInbox";

const navClassName = ({ isActive }: { isActive: boolean }) =>
  `hs-store-nav__link${isActive ? " hs-store-nav__link--active" : ""}`;

const Navigation = () => {
  const { isHappyshop, name, preview } = useShop();
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const totalQuantity = useAppSelector((state) => state.cart.totalQuantity);
  const currentUser = useAppSelector((state) => state.user.currentUser);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isAccountOpen, setIsAccountOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const searchButtonRef = useRef<HTMLButtonElement>(null);
  const accountButtonRef = useRef<HTMLButtonElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const logoutBusy = useRef(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [inboxUnreadCount, setInboxUnreadCount] = useState(0);

  const userId = currentUser?.userId;
  const roleName = currentUser?.userRole.name.toUpperCase() ?? "";
  // Only HappyShop shares its storefront address with the back office.
  const isAdmin = isHappyshop && roleName.includes("ADMIN");
  const unreadCount = currentUser ? inboxUnreadCount : 0;
  const menuLabel = unreadCount > 0
    ? `${isMenuOpen ? "Đóng menu" : "Mở menu"}, ${unreadCount} thông báo chưa đọc`
    : isMenuOpen ? "Đóng menu" : "Mở menu";
  const cartLabel = `Giỏ hàng, ${totalQuantity} sản phẩm`;

  useEffect(() => {
    const onScroll = () => setIsScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      if (navRef.current?.contains(event.target as Node) || document.querySelector('[aria-modal="true"]')) return;
      setIsAccountOpen(false);
      setIsSearchOpen(false);
      setIsMenuOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (document.querySelector('[aria-modal="true"]')) return;
      if (isSearchOpen || isAccountOpen) {
        if (isSearchOpen) searchButtonRef.current?.focus();
        else accountButtonRef.current?.focus();
        setIsSearchOpen(false);
        setIsAccountOpen(false);
        return;
      }
      if (isMenuOpen) {
        setIsMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isAccountOpen, isSearchOpen, isMenuOpen]);

  const closeNavigation = () => {
    setIsMenuOpen(false);
    setIsAccountOpen(false);
    setIsSearchOpen(false);
  };

  const handleSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const query = searchQuery.trim();
    if (!query) return;
    navigate(`/products?search=${encodeURIComponent(query)}`);
    setSearchQuery("");
    setIsSearchOpen(false);
    setIsMenuOpen(false);
  };

  const handleLogout = async () => {
    if (logoutBusy.current) return;
    const issuingToken = sessionStorage.getItem(shopKey("token"));
    logoutBusy.current = true; setLoggingOut(true);
    try {
      await logoutUser();
      if (!sameLogin(sessionStorage.getItem(shopKey("token")), issuingToken)) return;
      dispatch(logout());
      closeNavigation();
      navigate("/login");
    } catch {
      if (sameLogin(sessionStorage.getItem(shopKey("token")), issuingToken)) toast.error("Không thể đăng xuất. Vui lòng thử lại.");
    } finally {
      logoutBusy.current = false; setLoggingOut(false);
    }
  };

  return (
    <nav
      aria-label="Điều hướng chính"
      className={`hs-store-nav${isScrolled ? " is-scrolled" : ""}`}
      ref={navRef}
    >
      <div className="hs-store-nav__inner">
        <NavLink
          aria-label={`${name} — Trang chủ`}
          className="hs-store-nav__brand"
          onClick={closeNavigation}
          to="/"
        >
          <span aria-hidden="true" className="hs-store-nav__mark">
            <ShoppingBag size={16} strokeWidth={2.2} />
          </span>
          <strong><ShopBrand /></strong>
        </NavLink>

        <IconButton
          aria-controls="store-navigation-menu"
          aria-expanded={isMenuOpen}
          className="hs-store-nav__menu-button"
          label={menuLabel}
          onClick={() => setIsMenuOpen((open) => !open)}
          ref={menuButtonRef}
        >
          {isMenuOpen ? <X size={19} strokeWidth={2} /> : <Menu size={19} strokeWidth={2} />}
          {unreadCount > 0 && <span aria-hidden="true" className="hs-store-nav__menu-unread" />}
        </IconButton>

        <div
          className={`hs-store-nav__content${
            isMenuOpen ? " hs-store-nav__content--open" : ""
          }`}
          id="store-navigation-menu"
        >
          <div className="hs-store-nav__links">
            <NavLink className={navClassName} onClick={closeNavigation} to="/">
              Trang chủ
            </NavLink>
            <NavLink className={navClassName} onClick={closeNavigation} to="/products">
              Sản phẩm
            </NavLink>
            {currentUser && <NavLink className={navClassName} onClick={closeNavigation} to="/favorites">Yêu thích</NavLink>}
            {isHappyshop && <>
              <NavLink className={navClassName} onClick={closeNavigation} to="/about">
                Câu chuyện
              </NavLink>
              <NavLink className={navClassName} onClick={closeNavigation} to="/contact">
                Liên hệ
              </NavLink>
            </>}
          </div>

          <div className="hs-store-nav__actions">
            {isAdmin && (
              <NavLink className="hs-store-nav__admin-link" onClick={closeNavigation} to="/admin">
                <Store aria-hidden="true" size={14} strokeWidth={2} />
                Quản lý
              </NavLink>
            )}

            {currentUser && (
              <NotificationInbox
                key={currentUser.userId}
                onNavigate={closeNavigation}
                onUnreadCountChange={setInboxUnreadCount}
                scope="customer"
                sessionKey={`${shopBase}:customer:${currentUser.userId}`}
              />
            )}

            <div className="hs-store-nav__disclosure">
              <IconButton
                aria-controls="store-search-panel"
                aria-expanded={isSearchOpen}
                label="Tìm kiếm"
                onClick={() => {
                  setIsSearchOpen((open) => !open);
                  setIsAccountOpen(false);
                }}
                ref={searchButtonRef}
              >
                <Search size={18} strokeWidth={1.85} />
              </IconButton>
              {isSearchOpen && (
                <div className="hs-store-nav__panel hs-store-nav__search-panel" id="store-search-panel">
                  <form aria-label="Tìm kiếm sản phẩm" onSubmit={handleSearch} role="search">
                    <label className="hs-store-nav__search-label" htmlFor="store-search-input">
                      Từ khóa sản phẩm
                    </label>
                    <div className="hs-store-nav__search-row">
                      <input
                        autoFocus
                        id="store-search-input"
                        onChange={(event) => setSearchQuery(event.target.value)}
                        placeholder={isHappyshop ? "Áo sơ mi, váy, phụ kiện..." : "Tên sản phẩm"}
                        type="search"
                        value={searchQuery}
                      />
                      <IconButton label="Gửi tìm kiếm" type="submit">
                        <Search size={16} strokeWidth={2} />
                      </IconButton>
                    </div>
                  </form>
                </div>
              )}
            </div>

            {!preview && <div className="hs-store-nav__disclosure">
              <IconButton
                aria-controls="store-account-menu"
                aria-expanded={isAccountOpen}
                label="Tài khoản"
                onClick={() => {
                  setIsAccountOpen((open) => !open);
                  setIsSearchOpen(false);
                }}
                ref={accountButtonRef}
              >
                <User size={18} strokeWidth={1.85} />
              </IconButton>
              {isAccountOpen && (
                <div
                  aria-label="Menu tài khoản"
                  className="hs-store-nav__panel hs-store-nav__account-panel"
                  id="store-account-menu"
                >
                  {userId ? (
                    <>
                      <NavLink onClick={closeNavigation} to={`/user-account/${userId}`}>
                        <UserCircle aria-hidden="true" size={16} strokeWidth={1.85} />
                        Tài khoản
                      </NavLink>
                      <NavLink onClick={closeNavigation} to={`/orders/user/${userId}`}>
                        <ClipboardList aria-hidden="true" size={16} strokeWidth={1.85} />
                        Đơn hàng
                      </NavLink>
                      <button className="hs-store-nav__logout" disabled={loggingOut} onClick={handleLogout} type="button">
                        <LogOut aria-hidden="true" size={16} strokeWidth={1.85} />
                        Đăng xuất
                      </button>
                    </>
                  ) : (
                    <>
                      <NavLink onClick={closeNavigation} to="/login">
                        Đăng nhập
                      </NavLink>
                      <NavLink onClick={closeNavigation} to="/register">
                        Đăng ký
                      </NavLink>
                    </>
                  )}
                </div>
              )}
            </div>}

            {!preview && <NavLink
              aria-label={cartLabel}
              className="hs-store-nav__cart-link"
              onClick={closeNavigation}
              to="/cart"
            >
              <ShoppingBag aria-hidden="true" size={18} strokeWidth={1.9} />
              {totalQuantity > 0 && (
                <span aria-hidden="true" className="hs-store-nav__cart-count">
                  {totalQuantity > 99 ? "99+" : totalQuantity}
                </span>
              )}
            </NavLink>}
          </div>
        </div>
      </div>
    </nav>
  );
};

export default Navigation;
