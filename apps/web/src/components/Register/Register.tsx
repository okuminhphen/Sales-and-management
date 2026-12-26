import "../Login/Login.scss";
import "./Register.scss";
import FormField from "../storefront/FormField";
import { Button } from "../ui";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import { toast } from "react-toastify";
import { useShop } from "../../providers/ShopProvider";
import { registerNewUser } from "../../services/userService";
import { FaUserPlus, FaShoppingBag, FaArrowLeft, FaCheckCircle, FaExclamationTriangle, FaRedo } from "react-icons/fa";
import type { TokenResponse } from "@react-oauth/google";
import { useGoogleReCaptcha } from "react-google-recaptcha-v3";
import { isAxiosError } from "axios";
import { useAppDispatch } from "../../store/hooks";
import { fetchCart } from "../../store/slices/cartSlice";
import { setUser } from "../../store/slices/userSlice";
import {
  createEmailVerificationChallenge,
  loginWithGoogle,
  verifyEmailChallenge,
} from "../../services/authService";
import {
  EMAIL_VERIFICATION_ENABLED,
  GOOGLE_OAUTH_ENABLED,
  RECAPTCHA_ENABLED,
} from "../../config/auth";
import { GoogleOAuthButton } from "../Auth/GoogleOAuthButton";
import type { ApiEnvelope } from "../../types/http";
import { CUSTOMER_PHONE_ERROR, isValidCustomerPhone } from "../../utils/customerPhone";
import { customerReturnState } from "../../utils/customerReturnPath";

type RegisterStep = "FORM" | "OTP_PENDING" | "REGISTRATION_FAILED";

/**
 * Extracts a user-facing error message from an unknown caught value.
 * Prioritises the API envelope EM field, then falls back to a safe generic message.
 */
const extractErrorMessage = (error: unknown, fallback: string): string => {
  if (isAxiosError<ApiEnvelope<unknown>>(error)) {
    return error.response?.data?.EM || fallback;
  }
  return fallback;
};

const Register = () => {
  const { isHappyshop, name } = useShop();
  const navigate = useNavigate();
  const location = useLocation();
  const returnState = customerReturnState(location.state);
  const { executeRecaptcha } = useGoogleReCaptcha();
  const dispatch = useAppDispatch();

  // State machine step
  const [step, setStep] = useState<RegisterStep>("FORM");

  // Form input states
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  // OTP states
  const [challengeId, setChallengeId] = useState("");
  const [otp, setOtp] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const [attemptsRemaining, setAttemptsRemaining] = useState<number | null>(null);
  const [otpError, setOtpError] = useState("");

  // Token & failure recovery states (Required 7)
  const [verificationToken, setVerificationToken] = useState<string | null>(null);
  const [registrationError, setRegistrationError] = useState<string>("");
  const [isRetryableError, setIsRetryableError] = useState<boolean>(false);

  // Loading states
  const [isSubmitting, setIsSubmitting] = useState(false);
  const busy = useRef(false);
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  // One owner spans CAPTCHA, OTP verification and the subsequent registration.
  const runOperation = async (operation: () => Promise<void>) => {
    if (busy.current || !active.current) return;
    busy.current = true; setIsSubmitting(true);
    try { await operation(); }
    finally { busy.current = false; if (active.current) setIsSubmitting(false); }
  };

  // Countdown timer effect
  useEffect(() => {
    if (cooldown <= 0) return;
    const interval = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [cooldown]);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const isValidInputs = (): boolean => {
    setFieldErrors({});
    const errors: Record<string, string> = {};

    const trimmedEmail = email.trim();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!trimmedEmail) {
      errors.email = "Vui lòng nhập email";
    } else if (!emailRegex.test(trimmedEmail)) {
      errors.email = "Email không đúng định dạng";
    }

    const trimmedPhone = phone.trim();
    if (!trimmedPhone) {
      errors.phone = "Vui lòng nhập số điện thoại";
    } else if (!isValidCustomerPhone(trimmedPhone)) {
      errors.phone = CUSTOMER_PHONE_ERROR;
    }

    const trimmedUsername = username.trim();
    if (!trimmedUsername) {
      errors.username = "Vui lòng nhập tên người dùng";
    } else if (trimmedUsername.length < 3 || trimmedUsername.length > 100) {
      errors.username = "Tên người dùng phải từ 3 đến 100 ký tự";
    }

    if (!password) {
      errors.password = "Vui lòng nhập mật khẩu";
    } else if (password.length < 8 || password.length > 128) {
      errors.password = "Mật khẩu phải từ 8 đến 128 ký tự";
    }

    if (password !== confirmPassword) {
      errors.confirmPassword = "Mật khẩu xác nhận không khớp";
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      const firstError = Object.values(errors)[0];
      toast.error(firstError);
      return false;
    }

    return true;
  };

  const getRecaptchaTokenIfEnabled = async (
    action: string,
  ): Promise<string | undefined | null> => {
    if (!RECAPTCHA_ENABLED) {
      return undefined;
    }

    if (!executeRecaptcha) {
      toast.error("reCAPTCHA chưa sẵn sàng, vui lòng thử lại sau giây lát");
      return null;
    }

    try {
      return await executeRecaptcha(action);
    } catch {
      if (active.current) toast.error("Xác minh reCAPTCHA thất bại");
      return null;
    }
  };

  const handleGoogleSuccess = (credentialResponse: TokenResponse) => runOperation(async () => {
    try {
      const recaptchaToken = await getRecaptchaTokenIfEnabled("register");
      if (recaptchaToken === null || !active.current) return;
      const response = await loginWithGoogle(credentialResponse);
      if (!active.current) return;
      toast.success("Đăng nhập thành công!");
      dispatch(setUser(response.data.DT));
      void dispatch(fetchCart());
      navigate("/");
    } catch {
      if (active.current) toast.error("Không thể đăng nhập bằng Google.");
    }
  });

  // Step 1: Validate form, verify captcha, and request OTP challenge
  const handleRequestOtp = () => runOperation(async () => {
    if (!isValidInputs()) return;

    if (!EMAIL_VERIFICATION_ENABLED) {
      await executeRegistration();
      return;
    }

    const recaptchaToken = await getRecaptchaTokenIfEnabled("register");
    if (recaptchaToken === null || !active.current) return;

    setOtpError("");
    try {
      const response = recaptchaToken
        ? await createEmailVerificationChallenge(email.trim(), recaptchaToken)
        : await createEmailVerificationChallenge(email.trim());
      if (!active.current) return;
      const data = response.data;
      if (data.EC === 0 && data.DT) {
        setChallengeId(data.DT.challengeId);
        setCooldown(data.DT.resendAfterSeconds || 60);
        setAttemptsRemaining(null);
        setStep("OTP_PENDING");
        toast.success("Mã xác thực OTP đã được gửi đến email của bạn!");
      } else {
        toast.error(data.EM || "Không thể gửi mã xác thực");
      }
    } catch (error: unknown) {
      const msg = extractErrorMessage(error, "Lỗi khi gửi yêu cầu xác thực email");
      if (active.current) toast.error(msg);
    }
  });

  // Step 2a: Resend OTP
  const handleResendOtp = () => runOperation(async () => {
    if (cooldown > 0) return;

    const recaptchaToken = await getRecaptchaTokenIfEnabled("register");
    if (recaptchaToken === null || !active.current) return;

    setOtpError("");
    try {
      const response = recaptchaToken
        ? await createEmailVerificationChallenge(email.trim(), recaptchaToken)
        : await createEmailVerificationChallenge(email.trim());
      if (!active.current) return;
      const data = response.data;
      if (data.EC === 0 && data.DT) {
        setChallengeId(data.DT.challengeId);
        setCooldown(data.DT.resendAfterSeconds || 60);
        setAttemptsRemaining(null);
        setOtp("");
        toast.success("Đã gửi mã xác thực mới vào email của bạn!");
      } else {
        toast.error(data.EM || "Không thể gửi lại mã xác thực");
      }
    } catch (error: unknown) {
      const msg = extractErrorMessage(error, "Lỗi khi gửi lại mã xác thực");
      if (active.current) toast.error(msg);
    }
  });

  // Finalize registration with token
  const executeRegistration = async (token?: string) => {
    setRegistrationError("");
    try {
      const regRes = await registerNewUser(
        email.trim(),
        phone.trim(),
        username.trim(),
        password,
        token
      );
      if (!active.current) return;

      const regData = regRes.data;
      if (+regData.EC === 0) {
        toast.success("Đăng ký tài khoản thành công! Vui lòng đăng nhập.");
        navigate("/login", { state: returnState });
      } else {
        const errorMsg = regData.EM || "Đăng ký không thành công";
        const isEmailExists =
          errorMsg.includes("already exist") || errorMsg.includes("đã tồn tại");
        setIsRetryableError(!isEmailExists);
        setRegistrationError(errorMsg);
        setStep("REGISTRATION_FAILED");
        toast.error(errorMsg);
      }
    } catch (error: unknown) {
      if (!active.current) return;
      const msg = extractErrorMessage(
        error,
        "Có lỗi xảy ra khi tạo tài khoản. Vui lòng thử lại."
      );
      setIsRetryableError(true);
      setRegistrationError(msg);
      setStep("REGISTRATION_FAILED");
      toast.error(msg);
    }
  };

  // Step 2b: Verify OTP and complete registration
  const handleVerifyAndRegister = () => runOperation(async () => {
    if (!otp || otp.trim().length !== 6) {
      setOtpError("Vui lòng nhập đầy đủ 6 chữ số OTP");
      return;
    }

    setOtpError("");
    try {
      // 1. Verify OTP with challengeId
      const verifyRes = await verifyEmailChallenge(challengeId, otp.trim());
      if (!active.current) return;
      const verifyData = verifyRes.data;

      if (verifyData.EC !== 0 || !verifyData.DT?.verificationToken) {
        const remaining = verifyData.DT?.attemptsRemaining;
        if (typeof remaining === "number") {
          setAttemptsRemaining(remaining);
          setOtpError(`Mã không đúng. Bạn còn ${remaining} lần thử.`);
        } else {
          setOtpError(verifyData.EM || "Xác minh OTP thất bại");
        }
        return;
      }

      const token = verifyData.DT.verificationToken;
      setVerificationToken(token);

      // 2. Finalize registration with token
      await executeRegistration(token);
    } catch (error: unknown) {
      if (!active.current) return;
      if (isAxiosError<ApiEnvelope<{ attemptsRemaining?: number }>>(error)) {
        const errorData = error.response?.data;
        const msg = errorData?.EM || "Có lỗi xảy ra khi xác thực mã OTP";
        if (typeof errorData?.DT?.attemptsRemaining === "number") {
          setAttemptsRemaining(errorData.DT.attemptsRemaining);
          setOtpError(`Mã không đúng. Bạn còn ${errorData.DT.attemptsRemaining} lần thử.`);
        } else {
          setOtpError(msg);
        }
        toast.error(msg);
      } else {
        const msg = "Có lỗi xảy ra khi xác thực mã OTP";
        setOtpError(msg);
        toast.error(msg);
      }
    }
  });

  return (
    <div className="hs-auth-page hs-register-page">
      <aside className="hs-auth-page__story">
        <Link aria-label={name + " — Trang chủ"} className="hs-auth-page__brand" to="/">
          <FaShoppingBag aria-hidden="true" /><bdi>{name}</bdi>
        </Link>
        <div>
          <p className="hs-auth-page__eyebrow">Tài khoản của bạn</p>
          <h2>Theo dõi đơn hàng</h2>
          <p>Đăng nhập để xem lại các đơn đã đặt và kiểm tra trạng thái nhận hàng.</p>
        </div>
      </aside>
      <main className="hs-auth-page__panel">
        <div className="hs-auth-page__form-wrap">
          {step === "FORM" ? (
            <>
              <h1><FaUserPlus aria-hidden="true" />Đăng ký tài khoản</h1>
              <p className="hs-auth-page__intro">
                {isHappyshop ? "Tạo tài khoản để đặt hàng và lưu sản phẩm yêu thích."
                  : "Nếu đã có tài khoản ở cửa hàng khác, bạn không cần đăng ký lại. Hãy đăng nhập bằng email và mật khẩu đó."}
              </p>
              <form noValidate onSubmit={(event) => { event.preventDefault(); void handleRequestOtp(); }}>
                <FormField id="floatingEmail" label="Email" type="email" autoComplete="email"
                  disabled={isSubmitting} error={fieldErrors.email} value={email} onChange={(e) => setEmail(e.target.value)} />
                <FormField id="floatingPhone" label="Số điện thoại" type="tel" autoComplete="tel"
                  disabled={isSubmitting} error={fieldErrors.phone} value={phone} onChange={(e) => setPhone(e.target.value)} />
                <FormField id="floatingUsername" label="Tên người dùng" autoComplete="username"
                  disabled={isSubmitting} error={fieldErrors.username} value={username} onChange={(e) => setUsername(e.target.value)} />
                <FormField id="floatingPassword" label="Mật khẩu" type="password" autoComplete="new-password"
                  disabled={isSubmitting} error={fieldErrors.password} value={password} onChange={(e) => setPassword(e.target.value)} />
                <FormField id="floatingConfirmPassword" label="Nhập lại mật khẩu" type="password" autoComplete="new-password"
                  disabled={isSubmitting} error={fieldErrors.confirmPassword} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
                <Button size="lg" type="submit" data-testid="request-otp-btn" loading={isSubmitting}>
                  {isSubmitting ? (EMAIL_VERIFICATION_ENABLED ? "Đang gửi mã OTP..." : "Đang đăng ký...")
                    : <><FaUserPlus aria-hidden="true" />Đăng ký</>}
                </Button>
              </form>
              {GOOGLE_OAUTH_ENABLED && (
                <div className="hs-auth-page__oauth">
                  <span>Hoặc</span>
                  <GoogleOAuthButton label="Đăng ký bằng Google" errorMessage="Không thể đăng ký bằng Google." onSuccess={handleGoogleSuccess} />
                </div>
              )}
            </>
          ) : step === "OTP_PENDING" ? (
            <>
              <div className="hs-register-page__heading">
                <Button variant="ghost" size="sm" onClick={() => setStep("FORM")} data-testid="back-to-form-btn"
                  disabled={isSubmitting} aria-label="Quay lại sửa thông tin" title="Quay lại sửa thông tin">
                  <FaArrowLeft aria-hidden="true" />
                </Button>
                <h1>Xác thực Email</h1>
              </div>
              <p className="hs-auth-page__intro">
                Mã xác thực 6 số đã được gửi tới <strong>{email}</strong>. Vui lòng kiểm tra hộp thư (bao gồm cả thư rác).
              </p>
              <form noValidate onSubmit={(event) => { event.preventDefault(); void handleVerifyAndRegister(); }}>
                <FormField id="floatingOtp" label="Nhập mã OTP 6 chữ số" data-testid="otp-input" autoFocus
                  maxLength={6} inputMode="numeric" autoComplete="one-time-code" placeholder="123456"
                  disabled={isSubmitting} error={otpError} value={otp} onChange={(e) => {
                    setOtp(e.target.value.replace(/\D/g, ""));
                    if (otpError) setOtpError("");
                  }} />
                <Button size="lg" type="submit" data-testid="verify-otp-btn" loading={isSubmitting} disabled={otp.length !== 6}>
                  {isSubmitting ? "Đang xác thực..." : <><FaCheckCircle aria-hidden="true" />Xác nhận đăng ký</>}
                </Button>
                {cooldown > 0 ? (
                  <p className="hs-register-page__cooldown">Gửi lại mã sau <strong>{cooldown}s</strong></p>
                ) : (
                  <Button variant="ghost" data-testid="resend-otp-btn" onClick={handleResendOtp} disabled={isSubmitting}>
                    <FaRedo aria-hidden="true" />Gửi lại mã OTP
                  </Button>
                )}
                <Button variant="secondary" onClick={() => setStep("FORM")} disabled={isSubmitting}>
                  <FaArrowLeft aria-hidden="true" />Thay đổi email hoặc thông tin
                </Button>
              </form>
            </>
          ) : (
            <>
              <h1><FaExclamationTriangle aria-hidden="true" />Đăng ký chưa hoàn tất</h1>
              <div className="hs-auth-page__error" role="alert">
                {registrationError || "Đã xảy ra lỗi trong quá trình tạo tài khoản."}
              </div>
              <div className="hs-register-page__actions">
                {isRetryableError && verificationToken && (
                  <Button size="lg" data-testid="retry-register-btn" loading={isSubmitting}
                    onClick={() => void runOperation(() => executeRegistration(verificationToken))}>
                    {isSubmitting ? "Đang thử lại..." : <><FaRedo aria-hidden="true" />Thử lại hoàn tất đăng ký</>}
                  </Button>
                )}
                <Button variant="secondary" data-testid="return-to-form-btn" disabled={isSubmitting}
                  onClick={() => { setVerificationToken(null); setStep("FORM"); }}>
                  <FaArrowLeft aria-hidden="true" />Quay lại sửa thông tin
                </Button>
              </div>
            </>
          )}
          <p className="hs-auth-page__switch">
            Đã có tài khoản? <Link to="/login" state={returnState}>Đăng nhập</Link>
          </p>
        </div>
      </main>
    </div>
  );
};

export default Register;
