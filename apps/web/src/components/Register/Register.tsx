import "./Register.scss";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import { toast } from "react-toastify";
import { useShop } from "../../providers/ShopProvider";
import { registerNewUser } from "../../services/userService";
import {
  FaUserAlt,
  FaLock,
  FaUserPlus,
  FaEnvelope,
  FaPhone,
  FaShoppingBag,
  FaTshirt,
  FaBed,
  FaKey,
  FaArrowLeft,
  FaCheckCircle,
  FaExclamationTriangle,
  FaRedo,
} from "react-icons/fa";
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

interface ValidationState {
  isValidEmail: boolean;
  isValidPhone: boolean;
  isValidUsername: boolean;
  isValidPassword: boolean;
  isValidConfirmPassword: boolean;
}

const defaultValidInput: ValidationState = {
  isValidEmail: true,
  isValidPhone: true,
  isValidUsername: true,
  isValidPassword: true,
  isValidConfirmPassword: true,
};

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

  const [objCheckInput, setObjCheckInput] = useState<ValidationState>(defaultValidInput);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const isValidInputs = (): boolean => {
    setObjCheckInput(defaultValidInput);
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
      setObjCheckInput({
        isValidEmail: !errors.email,
        isValidPhone: !errors.phone,
        isValidUsername: !errors.username,
        isValidPassword: !errors.password,
        isValidConfirmPassword: !errors.confirmPassword,
      });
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
      toast.success("Login successful!");
      dispatch(setUser(response.data.DT));
      void dispatch(fetchCart());
      navigate("/");
    } catch {
      if (active.current) toast.error("Google login failed!");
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

  // Need to import verifyEmailChallenge — it's already imported at top
  // (verifyEmailChallenge is imported from authService)

  return (
    <div className="register-container hs-register-page">
      <div className="container">
        <div className="row justify-content-center">
          <div className="col-md-9">
            <div className="card border-0 shadow">
              <div className="row g-0">
                {/* Banner section - left */}
                <div className="col-md-5 d-none d-md-block">
                  <div className="hs-register-page__story h-100 text-white d-flex flex-column justify-content-center p-4">
                    <div className="position-relative">
                      <div className="mb-4">
                        <FaShoppingBag className="fs-1 mb-2" />
                        <h2 className="fw-bold mb-1">{name}</h2>
                        {isHappyshop && <p className="small mb-3">
                          Thời trang thoải mái - Phong cách mỗi ngày
                        </p>}
                      </div>

                      {isHappyshop && <div className="mb-3">
                        <p className="fs-6 fw-light mb-2">
                          Sản phẩm chúng tôi cam kết:
                        </p>
                        <div className="d-flex align-items-center mb-2">
                          <div className="bg-white bg-opacity-25 p-1 rounded-circle me-2">
                            <FaTshirt className="fs-6" />
                          </div>
                          <span className="small">Chất liệu cao cấp</span>
                        </div>
                        <div className="d-flex align-items-center mb-2">
                          <div className="bg-white bg-opacity-25 p-1 rounded-circle me-2">
                            <FaBed className="fs-6" />
                          </div>
                          <span className="small">Form dáng thoải mái</span>
                        </div>
                      </div>}
                    </div>
                  </div>
                </div>

                {/* Form section - right */}
                <div className="col-md-7">
                  <div className="card-body p-3 p-md-4">
                    <div className="text-center d-md-none mb-3">
                      <FaShoppingBag className="text-primary fs-1 mb-2" />
                      <h3 className="fw-bold">{name}</h3>
                      {isHappyshop && <p className="text-muted small">
                        Thời trang thoải mái - Phong cách mỗi ngày
                      </p>}
                    </div>

                    {step === "FORM" ? (
                      <>
                        <div className="d-flex align-items-center mb-3">
                          <FaUserPlus className="text-primary me-2" />
                          <h1 className="h4 fw-bold mb-0">Đăng ký tài khoản</h1>
                        </div>

                        <p className="text-muted small mb-3">
                          {isHappyshop ? "Tạo tài khoản để mua sắm quần áo chất lượng cao"
                            : "Nếu đã có tài khoản ở cửa hàng khác, bạn không cần đăng ký lại. Hãy đăng nhập bằng email và mật khẩu đó."}
                        </p>

                        <div className="form-floating mb-2">
                          <input
                            type="email"
                            className={`form-control form-control-sm ${
                              !objCheckInput.isValidEmail ? "is-invalid" : ""
                            }`}
                            id="floatingEmail"
                            disabled={isSubmitting}
                            placeholder="Email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                          />
                          <label htmlFor="floatingEmail">
                            <FaEnvelope className="me-2" />
                            Email
                          </label>
                          {!objCheckInput.isValidEmail && (
                            <div className="invalid-feedback">
                              {fieldErrors.email || "Vui lòng nhập email hợp lệ"}
                            </div>
                          )}
                        </div>

                        <div className="form-floating mb-2">
                          <input
                            type="tel"
                            className={`form-control form-control-sm ${
                              !objCheckInput.isValidPhone ? "is-invalid" : ""
                            }`}
                            id="floatingPhone"
                            disabled={isSubmitting}
                            placeholder="Phone"
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                          />
                          <label htmlFor="floatingPhone">
                            <FaPhone className="me-2" />
                            Số điện thoại
                          </label>
                          {!objCheckInput.isValidPhone && (
                            <div className="invalid-feedback">
                              {fieldErrors.phone || CUSTOMER_PHONE_ERROR}
                            </div>
                          )}
                        </div>

                        <div className="form-floating mb-2">
                          <input
                            type="text"
                            className={`form-control form-control-sm ${
                              !objCheckInput.isValidUsername ? "is-invalid" : ""
                            }`}
                            id="floatingUsername"
                            disabled={isSubmitting}
                            placeholder="Username"
                            value={username}
                            onChange={(e) => setUsername(e.target.value)}
                          />
                          <label htmlFor="floatingUsername">
                            <FaUserAlt className="me-2" />
                            Tên người dùng
                          </label>
                          {!objCheckInput.isValidUsername && (
                            <div className="invalid-feedback">
                              {fieldErrors.username || "Vui lòng nhập tên người dùng (3 - 100 ký tự)"}
                            </div>
                          )}
                        </div>

                        <div className="form-floating mb-2">
                          <input
                            type="password"
                            className={`form-control form-control-sm ${
                              !objCheckInput.isValidPassword ? "is-invalid" : ""
                            }`}
                            id="floatingPassword"
                            disabled={isSubmitting}
                            placeholder="Password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                          />
                          <label htmlFor="floatingPassword">
                            <FaLock className="me-2" />
                            Mật khẩu
                          </label>
                          {!objCheckInput.isValidPassword && (
                            <div className="invalid-feedback">
                              {fieldErrors.password || "Mật khẩu phải từ 8 đến 128 ký tự"}
                            </div>
                          )}
                        </div>

                        <div className="form-floating mb-3">
                          <input
                            type="password"
                            className={`form-control form-control-sm ${
                              !objCheckInput.isValidConfirmPassword
                                ? "is-invalid"
                                : ""
                            }`}
                            id="floatingConfirmPassword"
                            disabled={isSubmitting}
                            placeholder="Confirm Password"
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                          />
                          <label htmlFor="floatingConfirmPassword">
                            <FaLock className="me-2" />
                            Nhập lại mật khẩu
                          </label>
                          {!objCheckInput.isValidConfirmPassword && (
                            <div className="invalid-feedback">
                              {fieldErrors.confirmPassword || "Mật khẩu xác nhận không khớp"}
                            </div>
                          )}
                        </div>

                        <div className="d-grid mb-3">
                          <button
                            className="btn btn-primary py-2"
                            data-testid="request-otp-btn"
                            onClick={handleRequestOtp}
                            disabled={isSubmitting}
                          >
                            {isSubmitting ? (
                              <>
                                <span
                                  className="spinner-border spinner-border-sm me-2"
                                  role="status"
                                  aria-hidden="true"
                                ></span>
                                {EMAIL_VERIFICATION_ENABLED ? "Đang gửi mã OTP..." : "Đang đăng ký..."}
                              </>
                            ) : (
                              <>
                                <FaUserPlus className="me-2" />
                                Đăng ký
                              </>
                            )}
                          </button>
                        </div>

                        {GOOGLE_OAUTH_ENABLED && (
                          <>
                            <div className="divider">
                              <p>HOẶC</p>
                            </div>

                            <div className="social-login-buttons d-grid gap-2 mb-3">
                              <GoogleOAuthButton
                                label="Đăng ký bằng Google"
                                errorMessage="Google registration failed!"
                                onSuccess={handleGoogleSuccess}
                              />
                            </div>
                          </>
                        )}
                      </>
                    ) : step === "OTP_PENDING" ? (
                      /* OTP_PENDING STEP */
                      <div className="otp-verification-section">
                        <div className="d-flex align-items-center mb-3">
                          <button
                            type="button"
                            className="btn btn-link p-0 me-2 text-decoration-none text-muted"
                            onClick={() => setStep("FORM")}
                            data-testid="back-to-form-btn"
                            disabled={isSubmitting}
                            title="Quay lại sửa thông tin"
                          >
                            <FaArrowLeft />
                          </button>
                          <h1 className="h4 fw-bold mb-0">Xác thực Email</h1>
                        </div>

                        <div className="alert alert-info py-2 px-3 small mb-3">
                          Mã xác thực 6 số đã được gửi tới <strong>{email}</strong>. Vui lòng kiểm tra hộp thư (bao gồm cả thư rác).
                        </div>

                        <div className="form-floating mb-3">
                          <input
                            type="text"
                            maxLength={6}
                            autoFocus
                            className={`form-control form-control-lg text-center fs-4 fw-bold hs-register-page__otp ${
                              otpError ? "is-invalid" : ""
                            }`}
                            id="floatingOtp"
                            data-testid="otp-input"
                            disabled={isSubmitting}
                            placeholder="123456"
                            value={otp}
                            onChange={(e) => {
                              const val = e.target.value.replace(/\D/g, "");
                              setOtp(val);
                              if (otpError) setOtpError("");
                            }}
                          />
                          <label htmlFor="floatingOtp">
                            <FaKey className="me-2" />
                            Nhập mã OTP 6 chữ số
                          </label>
                          {otpError && (
                            <div className="invalid-feedback d-block mt-1">
                              {otpError}
                            </div>
                          )}
                        </div>

                        <div className="d-grid mb-3">
                          <button
                            className="btn btn-primary py-2"
                            data-testid="verify-otp-btn"
                            onClick={handleVerifyAndRegister}
                            disabled={isSubmitting || otp.length !== 6}
                          >
                            {isSubmitting ? (
                              <>
                                <span
                                  className="spinner-border spinner-border-sm me-2"
                                  role="status"
                                  aria-hidden="true"
                                ></span>
                                Đang xác thực...
                              </>
                            ) : (
                              <>
                                <FaCheckCircle className="me-2" />
                                Xác nhận & Hoàn tất đăng ký
                              </>
                            )}
                          </button>
                        </div>

                        <div className="text-center mb-3">
                          {cooldown > 0 ? (
                            <span className="text-muted small">
                              Gửi lại mã sau <strong>{cooldown}s</strong>
                            </span>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-link btn-sm text-decoration-none"
                              data-testid="resend-otp-btn"
                              onClick={handleResendOtp}
                              disabled={isSubmitting}
                            >
                              Gửi lại mã OTP
                            </button>
                          )}
                        </div>

                        <div className="text-center">
                          <button
                            type="button"
                            className="btn btn-outline-secondary btn-sm"
                            onClick={() => setStep("FORM")}
                            disabled={isSubmitting}
                          >
                            <FaArrowLeft className="me-1" />
                            Thay đổi email hoặc thông tin
                          </button>
                        </div>
                      </div>
                    ) : (
                      /* REGISTRATION_FAILED STEP */
                      <div className="registration-failed-section">
                        <div className="d-flex align-items-center mb-3">
                          <FaExclamationTriangle className="text-danger me-2 fs-4" />
                          <h1 className="h4 fw-bold mb-0 text-danger">Đăng ký chưa hoàn tất</h1>
                        </div>

                        <div className="alert alert-danger py-2 px-3 small mb-3">
                          {registrationError || "Đã xảy ra lỗi trong quá trình tạo tài khoản."}
                        </div>

                        {isRetryableError && verificationToken && (
                          <div className="d-grid mb-3">
                            <button
                              type="button"
                              className="btn btn-primary py-2"
                              data-testid="retry-register-btn"
                              onClick={() => void runOperation(() => executeRegistration(verificationToken))}
                              disabled={isSubmitting}
                            >
                              {isSubmitting ? (
                                <>
                                  <span
                                    className="spinner-border spinner-border-sm me-2"
                                    role="status"
                                    aria-hidden="true"
                                  ></span>
                                  Đang thử lại...
                                </>
                              ) : (
                                <>
                                  <FaRedo className="me-2" />
                                  Thử lại hoàn tất đăng ký
                                </>
                              )}
                            </button>
                          </div>
                        )}

                        <div className="text-center">
                          <button
                            type="button"
                            className="btn btn-outline-secondary btn-sm"
                            data-testid="return-to-form-btn"
                            disabled={isSubmitting}
                            onClick={() => {
                              setVerificationToken(null);
                              setStep("FORM");
                            }}
                          >
                            <FaArrowLeft className="me-1" />
                            Quay lại sửa thông tin
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="login-link">
                      <p className="mb-0 small">
                        Đã có tài khoản?{" "}
                        <Link className="text-decoration-none fw-bold" to="/login" state={returnState}>
                          Đăng nhập
                        </Link>
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Register;
