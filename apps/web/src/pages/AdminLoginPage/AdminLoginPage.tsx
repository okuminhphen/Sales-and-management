import { useEffect, useState, type FormEvent } from "react";
import { FaEye, FaEyeSlash, FaLock, FaShieldAlt } from "react-icons/fa";
import { useLocation, useNavigate } from "react-router-dom";

import FormField from "../../components/storefront/FormField";
import { Button, IconButton } from "../../components/ui";
import { managedStoreId } from "../../config/shop";
import { useShop } from "../../providers/ShopProvider";
import { storeStudioEnabled } from "../../services/storeStudio";
import { useAppDispatch, useAppSelector } from "../../store/hooks";
import { clearAdminError, loginAdmin } from "../../store/slices/adminSlice";
import { adminReturnPath } from "../../utils/adminReturnPath";
import "./AdminLoginPage.scss";

const AdminLoginPage = () => {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const returnPath = adminReturnPath(useLocation().state);
  const { name, isHappyshop } = useShop();
  const { loading, error, isAuthenticated } = useAppSelector((state) => state.admin);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  // Why the last session ended. Kept here, because the store forgets its error with every form that closes.
  const [ended, setEnded] = useState(error);

  useEffect(() => {
    if (isAuthenticated) navigate(returnPath, { replace: true });
  }, [isAuthenticated, navigate, returnPath]);

  useEffect(() => () => { dispatch(clearAdminError()); }, [dispatch]);

  const usernameError = submitted && !username.trim() ? "Vui lòng nhập tên đăng nhập" : undefined;
  const passwordError = submitted && !password ? "Vui lòng nhập mật khẩu" : undefined;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitted(true);
    setEnded(null);
    const trimmedUsername = username.trim();
    if (!trimmedUsername || !password) return;
    dispatch(loginAdmin({ username: trimmedUsername, password }));
  };

  const clearError = () => {
    if (error) dispatch(clearAdminError());
  };

  return (
    <main className="hs-admin-login">
      <section className="hs-admin-login__story">
        <div className="hs-admin-login__brand">{isHappyshop && <span>H</span>}<strong>{name}</strong></div>
        <div>
          <p className="hs-admin-login__eyebrow">Operations workspace</p>
          <h1>Điều hành cửa hàng, rõ ràng trong từng quyết định.</h1>
          <p>Theo dõi đơn hàng, tồn kho và hiệu suất chi nhánh trong một không gian quản trị tập trung.</p>
        </div>
        <ul><li>Phạm vi truy cập theo vai trò</li><li>Dữ liệu vận hành thống nhất</li><li>Luồng kho và đơn hàng liền mạch</li></ul>
      </section>

      <section className="hs-admin-login__panel">
        <div className="hs-admin-login__form-wrap">
          <div className="hs-admin-login__mark"><FaShieldAlt aria-hidden="true" /></div>
          <p className="hs-admin-login__eyebrow">Khu vực dành cho nhân viên</p>
          <h2>Đăng nhập quản trị</h2>
          <p className="hs-admin-login__intro">{isHappyshop ? "Sử dụng tài khoản được cấp để tiếp tục." : "Dùng tài khoản của chủ cửa hàng hoặc tài khoản nhân viên được cấp."}</p>

          <form noValidate onSubmit={handleSubmit}>
            {(error || ended) && !usernameError && !passwordError && <p className="hs-admin-login__error" role="alert">{error || ended}</p>}
            <FormField
              autoComplete="username"
              error={usernameError}
              label={isHappyshop ? "Tên đăng nhập" : "Tên đăng nhập hoặc email"}
              onChange={(event) => { setUsername(event.target.value); clearError(); }}
              placeholder="Nhập tên đăng nhập"
              value={username}
            />
            <div className="hs-admin-login__password">
              <FormField
                autoComplete="current-password"
                error={passwordError}
                label="Mật khẩu"
                onChange={(event) => { setPassword(event.target.value); clearError(); }}
                placeholder="Nhập mật khẩu"
                type={showPassword ? "text" : "password"}
                value={password}
              />
              <IconButton label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"} onClick={() => setShowPassword((current) => !current)} size="sm">
                {showPassword ? <FaEyeSlash /> : <FaEye />}
              </IconButton>
            </div>
            <Button loading={loading} type="submit"><FaLock aria-hidden="true" /> Đăng nhập</Button>
          </form>
          <p className="hs-admin-login__help">Liên hệ {isHappyshop ? "quản trị hệ thống" : "chủ cửa hàng"} nếu bạn cần cấp lại quyền truy cập.</p>
          {storeStudioEnabled && managedStoreId !== null && <p className="hs-admin-login__help"><a href="/studio">Chọn cửa hàng khác</a></p>}
        </div>
      </section>
    </main>
  );
};

export default AdminLoginPage;
