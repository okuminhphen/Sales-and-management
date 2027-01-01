import { sameLogin } from "../../config/session";
import { type FormEvent, useEffect, useRef, useState } from "react";
import type { TokenResponse } from "@react-oauth/google";
import { useGoogleReCaptcha } from "react-google-recaptcha-v3";
import { FaArrowRight, FaCheck, FaShoppingBag } from "react-icons/fa";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { toast } from "react-toastify";

import { GOOGLE_OAUTH_ENABLED, RECAPTCHA_ENABLED } from "../../config/auth";
import { shopKey } from "../../config/shop";
import { useShop } from "../../providers/ShopProvider";
import { loginWithGoogle } from "../../services/authService";
import { useAppDispatch, useAppSelector } from "../../store/hooks";
import { fetchCart } from "../../store/slices/cartSlice";
import { clearError, loginByUser, logout, setUser } from "../../store/slices/userSlice";
import { GoogleOAuthButton } from "../Auth/GoogleOAuthButton";
import FormField from "../storefront/FormField/FormField";
import ShopBrand from "../storefront/ShopBrand/ShopBrand";
import { Button } from "../ui";
import "./Login.scss";
import { mergeGuestCart } from "../../services/guestCartMerge";
import { customerReturnPath, customerReturnState } from "../../utils/customerReturnPath";

interface FieldErrors { emailOrPhone?: string; password?: string }

const Login = () => {
  const { isHappyshop, name, closed } = useShop();
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const returnPath = customerReturnPath(location.state);
  const { executeRecaptcha } = useGoogleReCaptcha();
  const { loading, error: storeError } = useAppSelector((state) => state.user);
  const [emailOrPhone, setEmailOrPhone] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const submitBusy = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const active = useRef(false);
  const loginTask = useRef<{ abort: () => void } | null>(null);
  useEffect(() => {
    dispatch(clearError());
    active.current = true;
    return () => { active.current = false; loginTask.current?.abort(); };
  }, [dispatch]);

  const completeLogin = async (userId: string, token: string) => {
    const destination = returnPath.replace(/^\/(user-account|orders\/user)\/\d+(?=[?#]|$)/, (_, route) => `/${route}/${userId}`);
    const sameSession = () => sameLogin(sessionStorage.getItem(shopKey("token")), token);
    const ownsSession = () => active.current && sameSession();
    if (!ownsSession()) return;
    // A closed shop has no cart to merge into. The guest cart waits on this device.
    if (closed) { navigate(destination, { replace: true }); return; }
    try { await mergeGuestCart(userId); }
    catch { if (ownsSession()) toast.warning("Đã đăng nhập. Một phần giỏ khách chưa gộp được và vẫn được giữ trên thiết bị; kiểm tra lại giỏ hàng."); }
    if (!sameSession()) return;
    void dispatch(fetchCart());
    if (!active.current) return;
    navigate(destination, { replace: true });
  };

  const validate = (): boolean => {
    const next: FieldErrors = {};
    if (!emailOrPhone.trim()) next.emailOrPhone = "Vui lòng nhập email hoặc số điện thoại.";
    if (!password) next.password = "Vui lòng nhập mật khẩu.";
    setFieldErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitBusy.current) return;
    setSubmitError(null);
    if (!validate()) return;
    if (RECAPTCHA_ENABLED && !executeRecaptcha) {
      setSubmitError("Xác minh bảo mật chưa sẵn sàng. Vui lòng thử lại.");
      return;
    }
    submitBusy.current = true; setSubmitting(true);
    try {
      const recaptchaToken = RECAPTCHA_ENABLED ? await executeRecaptcha!("login") : undefined;
      if (!active.current) return;
      dispatch(logout());
      const task = dispatch(loginByUser({ emailOrPhone: emailOrPhone.trim(), password, recaptchaToken }));
      loginTask.current = task;
      const result = await task;
      if (!active.current) return;
      if (!loginByUser.fulfilled.match(result)) {
        setSubmitError(typeof result.payload === "string" ? result.payload : "Đăng nhập thất bại.");
        return;
      }
      await completeLogin(result.payload.userId, result.payload.token);
    } catch {
      if (active.current) setSubmitError("Không thể đăng nhập. Vui lòng thử lại.");
    } finally {
      loginTask.current = null;
      submitBusy.current = false; if (active.current) setSubmitting(false);
    }
  };

  const handleGoogleSuccess = async (credential: TokenResponse) => {
    if (submitBusy.current) return;
    submitBusy.current = true; setSubmitting(true);
    try {
      const response = await loginWithGoogle(credential);
      if (!active.current) return;
      dispatch(setUser(response.data.DT));
      await completeLogin(response.data.DT.userId, response.data.DT.token);
    } catch {
      if (active.current) toast.error("Không thể đăng nhập bằng Google.");
    } finally {
      submitBusy.current = false; if (active.current) setSubmitting(false);
    }
  };

  return (
    <div className="hs-auth-page">
      <aside className="hs-auth-page__story">
        <Link aria-label={`${name} — Trang chủ`} className="hs-auth-page__brand" to="/"><ShopBrand /></Link>
        <div><p className="hs-auth-page__eyebrow">Chào mừng trở lại</p><h2>{isHappyshop ? "Phong cách của bạn đang chờ" : closed ? `Đơn của bạn tại ${name}` : `Mua sắm tại ${name}`}</h2>{!closed && <p>Đăng nhập để tiếp tục giỏ hàng, theo dõi đơn và lưu những lựa chọn yêu thích.</p>}</div>
        {!closed && <ul><li><FaCheck aria-hidden="true" /> Theo dõi đơn hàng rõ ràng</li><li><FaCheck aria-hidden="true" /> Mua sắm nhanh hơn</li><li><FaCheck aria-hidden="true" /> Trải nghiệm cá nhân hóa</li></ul>}
      </aside>
      <main className="hs-auth-page__panel">
        <div className="hs-auth-page__form-wrap">
          <p className="hs-auth-page__eyebrow">Tài khoản {name}</p>
          <h1>Đăng nhập</h1>
          <p className="hs-auth-page__intro">{returnPath.startsWith("/studio") ? "Đăng nhập để tiếp tục với cửa hàng của bạn."
            : closed ? "Cửa hàng đang tạm đóng. Đăng nhập để xem các đơn bạn đã đặt ở đây."
            : isHappyshop ? "Chào mừng bạn trở lại."
            : "Nếu đã có tài khoản ở cửa hàng khác, hãy đăng nhập bằng email và mật khẩu đó."}</p>
          {(submitError || storeError) && <div className="hs-auth-page__error" role="alert">{submitError || storeError}</div>}
          <form noValidate onSubmit={handleLogin}>
            <FormField autoComplete="username" error={fieldErrors.emailOrPhone} label="Email hoặc số điện thoại" name="emailOrPhone" onChange={(event) => { setEmailOrPhone(event.target.value); setSubmitError(null); if (storeError) dispatch(clearError()); setFieldErrors((current) => ({ ...current, emailOrPhone: undefined })); }} placeholder="ban@example.com" value={emailOrPhone} />
            <FormField autoComplete="current-password" error={fieldErrors.password} label="Mật khẩu" name="password" onChange={(event) => { setPassword(event.target.value); setSubmitError(null); if (storeError) dispatch(clearError()); setFieldErrors((current) => ({ ...current, password: undefined })); }} type="password" value={password} />
            <Button loading={loading || submitting} size="lg" type="submit"><FaShoppingBag aria-hidden="true" /> Đăng nhập</Button>
          </form>
          {GOOGLE_OAUTH_ENABLED && <div className="hs-auth-page__oauth"><span>Hoặc</span><GoogleOAuthButton errorMessage="Không thể đăng nhập bằng Google." label="Đăng nhập bằng Google" onSuccess={handleGoogleSuccess} /></div>}
          {!closed && <p className="hs-auth-page__switch">Chưa có tài khoản? <Link to="/register" state={customerReturnState(location.state)}>Tạo tài khoản <FaArrowRight aria-hidden="true" /></Link></p>}
        </div>
      </main>
    </div>
  );
};

export default Login;
