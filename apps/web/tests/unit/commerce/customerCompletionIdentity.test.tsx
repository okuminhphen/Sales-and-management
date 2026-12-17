import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Register from "../../../src/components/Register/Register";
import userReducer, { loginByUser, logout, setUser } from "../../../src/store/slices/userSlice";
import type { UserSession } from "../../../src/types/auth";

const boundary = vi.hoisted(() => ({
  captcha: vi.fn(), login: vi.fn(), challenge: vi.fn(), verify: vi.fn(), register: vi.fn(), error: vi.fn(),
}));
vi.mock("../../../src/config/auth", () => ({ RECAPTCHA_ENABLED: true, EMAIL_VERIFICATION_ENABLED: true, GOOGLE_OAUTH_ENABLED: false }));
vi.mock("react-google-recaptcha-v3", () => ({ useGoogleReCaptcha: () => ({ executeRecaptcha: boundary.captcha }) }));
vi.mock("../../../src/services/userService", () => ({
  loginUser: boundary.login, registerNewUser: boundary.register, updateUserById: vi.fn(), updatePasswordById: vi.fn(),
}));
vi.mock("../../../src/services/authService", () => ({
  createEmailVerificationChallenge: boundary.challenge, verifyEmailChallenge: boundary.verify, loginWithGoogle: vi.fn(),
}));
vi.mock("../../../src/store/slices/cartSlice", () => ({ fetchCart: () => ({ type: "cart/testRead" }) }));
vi.mock("../../../src/components/Auth/GoogleOAuthButton", () => ({ GoogleOAuthButton: () => null }));
vi.mock("react-toastify", () => ({ toast: { error: boundary.error, success: vi.fn() } }));

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
const customer = (id: string, token: string): UserSession => ({
  userId: id, customerId: id, accountId: id, token, email: `customer-${id}@example.com`, userRole: { name: "CUSTOMER" },
} as UserSession);
const loginReceipt = (session: UserSession) => ({ data: { EC: 0, EM: "OK", DT: session } });
const challengeReceipt = () => ({ data: { EC: 0, EM: "OK", DT: { challengeId: "synthetic-challenge", resendAfterSeconds: 1, expiresInSeconds: 300 } } });
const verifyReceipt = () => ({ data: { EC: 0, EM: "OK", DT: { verificationToken: "synthetic-verification", expiresInSeconds: 600 } } });
const registrationReceipt = () => ({ data: { EC: 0, EM: "OK", DT: { accountId: "12", customerId: "12" } } });
const credentials = { emailOrPhone: "customer@example.com", password: "synthetic-password" };
function newStore() {
  const store = configureStore({ reducer: { user: userReducer } });
  store.dispatch(logout());
  return store;
}
function expectStoredSession(session: UserSession) {
  expect(sessionStorage.getItem("token")).toBe(session.token);
  expect(sessionStorage.getItem("role")).toBe("CUSTOMER");
  expect(JSON.parse(sessionStorage.getItem("userId") ?? "null")).toBe(session.userId);
  expect(JSON.parse(sessionStorage.getItem("user") ?? "null")).toEqual(session);
}
function openRegistration() {
  render(<Provider store={newStore()}><MemoryRouter initialEntries={["/register"]}><Routes>
    <Route path="/register" element={<Register />} />
    <Route path="/login" element={<h1>Đăng nhập sau đăng ký</h1>} />
  </Routes></MemoryRouter></Provider>);
  fireEvent.change(screen.getByPlaceholderText("Email"), { target: { value: "customer@example.com" } });
  fireEvent.change(screen.getByPlaceholderText("Phone"), { target: { value: "0901234567" } });
  fireEvent.change(screen.getByPlaceholderText("Username"), { target: { value: "customer" } });
  fireEvent.change(screen.getByPlaceholderText("Password"), { target: { value: "synthetic-password" } });
  fireEvent.change(screen.getByPlaceholderText("Confirm Password"), { target: { value: "synthetic-password" } });
}
async function requestOtp() {
  fireEvent.click(screen.getByTestId("request-otp-btn"));
  await screen.findByTestId("otp-input");
}

beforeEach(() => {
  vi.resetAllMocks(); sessionStorage.clear();
  boundary.captcha.mockResolvedValue("synthetic-captcha");
  boundary.challenge.mockResolvedValue(challengeReceipt());
  boundary.verify.mockResolvedValue(verifyReceipt());
  boundary.register.mockResolvedValue(registrationReceipt());
});
afterEach(() => { vi.useRealTimers(); sessionStorage.clear(); });

describe("customer login response ownership", () => {
  it("retains the newer successful login and every persisted credential when an older response arrives", async () => {
    const oldResponse = deferred<ReturnType<typeof loginReceipt>>();
    const current = customer("12", "synthetic-current-token");
    boundary.login.mockReturnValueOnce(oldResponse.promise).mockResolvedValueOnce(loginReceipt(current));
    const store = newStore();
    const oldTask = store.dispatch(loginByUser(credentials));
    await store.dispatch(loginByUser({ ...credentials, emailOrPhone: current.email }));
    oldResponse.resolve(loginReceipt(customer("11", "synthetic-old-token")));
    await oldTask;
    expect(store.getState().user.currentUser).toEqual(current);
    expectStoredSession(current);
  });

  it("cannot restore a session when logout occurs before a successful login response", async () => {
    const response = deferred<ReturnType<typeof loginReceipt>>(); boundary.login.mockReturnValue(response.promise);
    const store = newStore(); const task = store.dispatch(loginByUser(credentials));
    store.dispatch(logout());
    response.resolve(loginReceipt(customer("11", "synthetic-late-token"))); await task;
    expect(store.getState().user).toMatchObject({ currentUser: null, isAuthenticated: false, loading: false, error: null });
    for (const key of ["token", "role", "userId", "user"]) expect(sessionStorage.getItem(key)).toBeNull();
  });

  it("cannot replace a newly installed session after the original login was started", async () => {
    const response = deferred<ReturnType<typeof loginReceipt>>(); boundary.login.mockReturnValue(response.promise);
    const store = newStore(); const task = store.dispatch(loginByUser(credentials));
    const current = customer("12", "synthetic-installed-token");
    sessionStorage.setItem("token", current.token);
    sessionStorage.setItem("role", "CUSTOMER");
    sessionStorage.setItem("userId", JSON.stringify(current.userId));
    store.dispatch(setUser(current));
    response.resolve(loginReceipt(customer("11", "synthetic-late-token"))); await task;
    expect(store.getState().user.currentUser).toEqual(current);
    expectStoredSession(current);
  });

  it("does not clear the current pending state or surface an older login rejection", async () => {
    const oldResponse = deferred<ReturnType<typeof loginReceipt>>();
    const currentResponse = deferred<ReturnType<typeof loginReceipt>>();
    boundary.login.mockReturnValueOnce(oldResponse.promise).mockReturnValueOnce(currentResponse.promise);
    const store = newStore(); const oldTask = store.dispatch(loginByUser(credentials));
    const currentTask = store.dispatch(loginByUser({ ...credentials, emailOrPhone: "new@example.com" }));
    oldResponse.reject(new Error("old request failed")); await oldTask;
    const stateWhileCurrentPending = store.getState().user;
    const current = customer("12", "synthetic-current-token");
    currentResponse.resolve(loginReceipt(current)); await currentTask;
    expect(stateWhileCurrentPending.loading).toBe(true);
    expect(stateWhileCurrentPending.error).toBeNull();
    expectStoredSession(current);
  });

  it("does not persist credentials when an aborted login service later succeeds", async () => {
    const response = deferred<ReturnType<typeof loginReceipt>>(); boundary.login.mockReturnValue(response.promise);
    const store = newStore(); const task = store.dispatch(loginByUser(credentials));
    task.abort(); await task;
    response.resolve(loginReceipt(customer("11", "synthetic-aborted-token")));
    await response.promise; await Promise.resolve(); await Promise.resolve();
    expect(store.getState().user).toMatchObject({ currentUser: null, isAuthenticated: false, loading: false });
    for (const key of ["token", "role", "userId", "user"]) expect(sessionStorage.getItem(key)).toBeNull();
  });
});

describe("registration operation ownership", () => {
  it("issues only one OTP challenge across repeated clicks while the initial captcha is pending", async () => {
    const captcha = deferred<string>(); boundary.captcha.mockReturnValue(captcha.promise);
    openRegistration();
    fireEvent.click(screen.getByTestId("request-otp-btn"));
    fireEvent.click(screen.getByTestId("request-otp-btn"));
    const captchaAttempts = boundary.captcha.mock.calls.length;
    const submitDisabled = screen.getByTestId("request-otp-btn").hasAttribute("disabled");
    const emailDisabled = screen.getByPlaceholderText("Email").hasAttribute("disabled");
    await act(async () => captcha.resolve("synthetic-captcha"));
    await screen.findByTestId("otp-input");
    expect(captchaAttempts).toBe(1);
    expect(submitDisabled).toBe(true);
    expect(emailDisabled).toBe(true);
    expect(boundary.challenge).toHaveBeenCalledTimes(1);
  });

  it("keeps OTP resend and form navigation locked while the resend captcha is pending", async () => {
    openRegistration(); await requestOtp();
    const resend = await screen.findByTestId("resend-otp-btn", {}, { timeout: 2000 });
    const captcha = deferred<string>(); boundary.captcha.mockReturnValue(captcha.promise);
    fireEvent.click(resend); fireEvent.click(resend);
    const resendDisabled = resend.hasAttribute("disabled");
    const backDisabled = screen.getByTestId("back-to-form-btn").hasAttribute("disabled");
    const captchaAttempts = boundary.captcha.mock.calls.length;
    await act(async () => captcha.resolve("synthetic-resend-captcha"));
    await waitFor(() => expect(boundary.challenge.mock.calls.length).toBeGreaterThan(1));
    expect(resendDisabled).toBe(true);
    expect(backDisabled).toBe(true);
    expect(captchaAttempts).toBe(2);
    expect(boundary.challenge).toHaveBeenCalledTimes(2);
  });

  it("locks form navigation until both OTP verification and account creation have settled", async () => {
    const verify = deferred<ReturnType<typeof verifyReceipt>>(); boundary.verify.mockReturnValue(verify.promise);
    const register = deferred<ReturnType<typeof registrationReceipt>>(); boundary.register.mockReturnValue(register.promise);
    openRegistration(); await requestOtp();
    fireEvent.change(screen.getByTestId("otp-input"), { target: { value: "123456" } });
    fireEvent.click(screen.getByTestId("verify-otp-btn"));
    const backDuringVerify = screen.getByTestId("back-to-form-btn").hasAttribute("disabled");
    const editDuringVerify = screen.getByRole("button", { name: "Thay đổi email hoặc thông tin" }).hasAttribute("disabled");
    await act(async () => verify.resolve(verifyReceipt()));
    await waitFor(() => expect(boundary.register).toHaveBeenCalledTimes(1));
    const backDuringCreate = screen.getByTestId("back-to-form-btn").hasAttribute("disabled");
    fireEvent.click(screen.getByTestId("verify-otp-btn"));
    await act(async () => register.resolve(registrationReceipt()));
    expect(await screen.findByRole("heading", { name: "Đăng nhập sau đăng ký" })).toBeVisible();
    expect(backDuringVerify).toBe(true); expect(editDuringVerify).toBe(true); expect(backDuringCreate).toBe(true);
    expect(boundary.verify).toHaveBeenCalledTimes(1);
    expect(boundary.register).toHaveBeenCalledWith("customer@example.com", "0901234567", "customer", "synthetic-password", "synthetic-verification");
  });

  it("releases a failed captcha attempt and preserves inputs for a successful retry", async () => {
    boundary.captcha.mockRejectedValueOnce(new Error("captcha unavailable")).mockResolvedValue("synthetic-captcha");
    openRegistration(); fireEvent.click(screen.getByTestId("request-otp-btn"));
    await waitFor(() => expect(boundary.error).toHaveBeenCalledWith("Xác minh reCAPTCHA thất bại"));
    expect(screen.getByTestId("request-otp-btn")).toBeEnabled();
    expect(screen.getByPlaceholderText("Email")).toHaveValue("customer@example.com");
    expect(screen.getByPlaceholderText("Password")).toHaveValue("synthetic-password");
    expect(boundary.challenge).not.toHaveBeenCalled();
    await requestOtp();
    expect(boundary.challenge).toHaveBeenCalledTimes(1);
  });

  it("keeps retry account creation single-flight and blocks editing until the retry finishes", async () => {
    boundary.register.mockRejectedValueOnce(new Error("temporary outage"));
    openRegistration(); await requestOtp();
    fireEvent.change(screen.getByTestId("otp-input"), { target: { value: "123456" } });
    fireEvent.click(screen.getByTestId("verify-otp-btn"));
    await screen.findByTestId("retry-register-btn");
    const retry = deferred<ReturnType<typeof registrationReceipt>>(); boundary.register.mockReturnValue(retry.promise);
    fireEvent.click(screen.getByTestId("retry-register-btn"));
    fireEvent.click(screen.getByTestId("retry-register-btn"));
    const editDisabled = screen.getByTestId("return-to-form-btn").hasAttribute("disabled");
    await act(async () => retry.resolve(registrationReceipt()));
    expect(await screen.findByRole("heading", { name: "Đăng nhập sau đăng ký" })).toBeVisible();
    expect(editDisabled).toBe(true);
    expect(boundary.register).toHaveBeenCalledTimes(2);
    expect(boundary.verify).toHaveBeenCalledTimes(1);
  });
});
