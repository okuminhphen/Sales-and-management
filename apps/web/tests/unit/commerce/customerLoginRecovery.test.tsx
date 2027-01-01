import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Login from "../../../src/components/Login/Login";
import PrivateRoutes from "../../../src/routes/PrivateRoutes";
import userReducer, { logout, setUser } from "../../../src/store/slices/userSlice";
import type { UserSession } from "../../../src/types/auth";
import App from "../../../src/App";

const boundary = vi.hoisted(() => ({
  captcha: vi.fn(), password: vi.fn(), google: vi.fn(), merge: vi.fn(), warning: vi.fn(), error: vi.fn(),
}));
vi.mock("../../../src/config/auth", () => ({ RECAPTCHA_ENABLED: true, GOOGLE_OAUTH_ENABLED: true }));
vi.mock("react-google-recaptcha-v3", () => ({ useGoogleReCaptcha: () => ({ executeRecaptcha: boundary.captcha }) }));
vi.mock("../../../src/services/userService", () => ({ loginUser: boundary.password, updateUserById: vi.fn(), updatePasswordById: vi.fn() }));
vi.mock("../../../src/services/authService", () => ({ loginWithGoogle: boundary.google }));
vi.mock("../../../src/services/guestCartMerge", () => ({ mergeGuestCart: boundary.merge }));
vi.mock("../../../src/store/slices/cartSlice", () => ({ fetchCart: () => ({ type: "cart/testRead" }), loadLocalStorageCart: () => ({ type: "cart/testGuestRead" }) }));
vi.mock("react-toastify", () => ({ toast: { warning: boundary.warning, error: boundary.error }, ToastContainer: () => null, Bounce: "bounce" }));
vi.mock("../../../src/components/ChatBot/Bot", () => ({ default: () => null }));
vi.mock("../../../src/components/ChatRealTime/ChatRealTime", () => ({ default: () => null }));
vi.mock("../../../src/providers/RouteScopedRecaptchaProvider", () => ({ RouteScopedRecaptchaProvider: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("../../../src/routes/AppRoutes", () => ({ default: () => <><LocationProbe /><LoginRoutes /></> }));
vi.mock("../../../src/components/Auth/GoogleOAuthButton", () => ({
  GoogleOAuthButton: ({ onSuccess }: { onSuccess: (credential: { access_token: string }) => void }) =>
    <button type="button" onClick={() => onSuccess({ access_token: "synthetic-google-credential" })}>Đăng nhập Google thử nghiệm</button>,
}));

const session = { userId: "7", customerId: "7", accountId: "9", token: "synthetic-customer-token", email: "customer@example.com", userRole: { name: "CUSTOMER" } } as UserSession;
const receipt = () => ({ data: { EC: 0, DT: session, EM: "OK" } });
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function LocationProbe() {
  const location = useLocation();
  return <output aria-label="Current destination">{location.pathname}{location.search}{location.hash}</output>;
}
function LoginRoutes() {
  return <Routes>
    <Route path="/login" element={<Login />} />
    <Route path="/register" element={<h1>Đăng ký đã chọn</h1>} />
    <Route element={<PrivateRoutes />}>
      <Route path="/orders/details/:orderId" element={<h1>Đơn hàng đã yêu cầu</h1>} />
      <Route path="/orders/user/:userId" element={<h1>Danh sách đơn đã yêu cầu</h1>} />
      <Route path="/user-account/:userId" element={<h1>Hồ sơ đã yêu cầu</h1>} />
      <Route path="/payment" element={<h1>Thanh toán đã yêu cầu</h1>} />
    </Route>
    <Route path="/" element={<h1>Trang chủ sau đăng nhập</h1>} />
  </Routes>;
}
function open(path = "/login", state?: unknown) {
  const store = configureStore({ reducer: { user: userReducer } });
  store.dispatch(logout());
  render(<Provider store={store}><MemoryRouter initialEntries={[{ pathname: path.split(/[?#]/)[0], search: path.includes("?") ? `?${path.split("?")[1].split("#")[0]}` : "", hash: path.includes("#") ? `#${path.split("#")[1]}` : "", state }]}>
    <LocationProbe />
    <LoginRoutes />
  </MemoryRouter></Provider>);
  return store;
}
function fillPassword() {
  fireEvent.change(screen.getByRole("textbox", { name: "Email hoặc số điện thoại" }), { target: { value: "customer@example.com" } });
  fireEvent.change(screen.getByLabelText("Mật khẩu"), { target: { value: "synthetic-password" } });
}
function submitPassword() {
  fireEvent.submit(screen.getByRole("button", { name: "Đăng nhập" }).closest("form")!);
}

beforeEach(() => {
  vi.resetAllMocks(); sessionStorage.clear();
  boundary.captcha.mockResolvedValue("synthetic-captcha");
  boundary.password.mockResolvedValue(receipt()); boundary.google.mockResolvedValue(receipt());
  boundary.merge.mockResolvedValue(undefined);
});
afterEach(() => { sessionStorage.clear(); window.history.replaceState(null, "", "/"); });

describe("customer login journey recovery", () => {
  it.each(["password", "google"])("returns %s login to a protected order including query and hash", async method => {
    open("/orders/details/42?source=notification#items");
    await screen.findByRole("heading", { name: "Đăng nhập" });
    if (method === "password") { fillPassword(); submitPassword(); }
    else fireEvent.click(screen.getByRole("button", { name: "Đăng nhập Google thử nghiệm" }));
    await waitFor(() => expect(screen.getByLabelText("Current destination")).toHaveTextContent("/orders/details/42?source=notification#items"));
    expect(await screen.findByRole("heading", { name: "Đơn hàng đã yêu cầu" })).toBeVisible();
  });

  it("awaits Google guest-cart reconciliation before leaving login", async () => {
    const merge = deferred<void>(); boundary.merge.mockReturnValue(merge.promise);
    open(); fireEvent.click(screen.getByRole("button", { name: "Đăng nhập Google thử nghiệm" }));
    await act(async () => { await Promise.resolve(); });
    const mergeCalls = boundary.merge.mock.calls;
    const destinationWhileMerging = screen.getByLabelText("Current destination").textContent;
    await act(async () => merge.resolve());
    expect(mergeCalls).toEqual([["7"]]);
    expect(destinationWhileMerging).toBe("/login");
    expect(await screen.findByRole("heading", { name: "Trang chủ sau đăng nhập" })).toBeVisible();
  });

  it("warns about a partial Google guest merge while retaining a successful login", async () => {
    boundary.merge.mockRejectedValue(new Error("uncertain guest increment"));
    const store = open(); fireEvent.click(screen.getByRole("button", { name: "Đăng nhập Google thử nghiệm" }));
    await screen.findByRole("heading", { name: "Trang chủ sau đăng nhập" });
    expect(store.getState().user.isAuthenticated).toBe(true);
    expect(boundary.warning).toHaveBeenCalledWith(expect.stringMatching(/giỏ khách.*giữ/i));
    expect(boundary.error).not.toHaveBeenCalled();
  });

  it("accepts only one submit while reCAPTCHA is pending, before Redux loading starts", async () => {
    const captcha = deferred<string>(); boundary.captcha.mockReturnValue(captcha.promise);
    open(); fillPassword(); submitPassword(); submitPassword();
    const attempts = boundary.captcha.mock.calls.length;
    const disabledWhileCaptcha = screen.getByRole("button", { name: "Đăng nhập" }).hasAttribute("disabled");
    await act(async () => captcha.resolve("synthetic-captcha"));
    await screen.findByRole("heading", { name: "Trang chủ sau đăng nhập" });
    expect(attempts).toBe(1);
    expect(disabledWhileCaptcha).toBe(true);
    expect(boundary.password).toHaveBeenCalledTimes(1);
  });

  it("keeps the submit guard until guest-cart merge has settled", async () => {
    const merge = deferred<void>(); boundary.merge.mockReturnValue(merge.promise);
    open(); fillPassword(); submitPassword();
    await waitFor(() => expect(boundary.merge).toHaveBeenCalledTimes(1));
    submitPassword();
    await act(async () => { await Promise.resolve(); });
    const passwordCalls = boundary.password.mock.calls.length;
    await act(async () => merge.resolve());
    expect(passwordCalls).toBe(1);
    expect(await screen.findByRole("heading", { name: "Trang chủ sau đăng nhập" })).toBeVisible();
  });

  it("keeps one login attempt through the actual App authentication transition", async () => {
    const merge = deferred<void>(); boundary.merge.mockReturnValue(merge.promise);
    const store = configureStore({ reducer: { user: userReducer, admin: () => ({ adminInfo: null }) } });
    store.dispatch(logout()); window.history.replaceState(null, "", "/login");
    render(<Provider store={store}><App /></Provider>);
    fillPassword(); submitPassword();
    await waitFor(() => expect(boundary.merge).toHaveBeenCalledTimes(1));
    fillPassword(); submitPassword();
    await act(async () => { await Promise.resolve(); });
    const passwordCalls = boundary.password.mock.calls.length;
    await act(async () => merge.resolve());
    expect(passwordCalls).toBe(1);
    expect(await screen.findByRole("heading", { name: "Trang chủ sau đăng nhập" })).toBeVisible();
  });

  it("releases the submit guard after a rejected captcha so the customer can retry", async () => {
    boundary.captcha.mockRejectedValueOnce(new Error("captcha unavailable")).mockResolvedValue("synthetic-captcha");
    open(); fillPassword(); submitPassword();
    expect(await screen.findByRole("alert")).toHaveTextContent("Không thể đăng nhập");
    expect(screen.getByRole("button", { name: "Đăng nhập" })).toBeEnabled();
    submitPassword();
    expect(await screen.findByRole("heading", { name: "Trang chủ sau đăng nhập" })).toBeVisible();
    expect(boundary.password).toHaveBeenCalledTimes(1);
  });

  it("does not authenticate when the customer leaves while captcha is pending", async () => {
    const captcha = deferred<string>(); boundary.captcha.mockReturnValue(captcha.promise);
    const store = open(); fillPassword(); submitPassword();
    fireEvent.click(screen.getByRole("link", { name: "Tạo tài khoản" }));
    await screen.findByRole("heading", { name: "Đăng ký đã chọn" });
    await act(async () => captcha.resolve("synthetic-captcha"));
    expect(boundary.password).not.toHaveBeenCalled();
    expect(store.getState().user.isAuthenticated).toBe(false);
    expect(screen.getByLabelText("Current destination")).toHaveTextContent("/register");
  });

  it("does not restore authentication or merge after leaving a pending login", async () => {
    const login = deferred<ReturnType<typeof receipt>>(); boundary.password.mockReturnValue(login.promise);
    const store = open(); fillPassword(); submitPassword();
    await waitFor(() => expect(boundary.password).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("link", { name: "Tạo tài khoản" }));
    await screen.findByRole("heading", { name: "Đăng ký đã chọn" });
    await act(async () => login.resolve(receipt()));
    expect(store.getState().user.isAuthenticated).toBe(false);
    expect(sessionStorage.getItem("token")).toBeNull();
    expect(boundary.merge).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Current destination")).toHaveTextContent("/register");
  });

  it("does not redirect after the customer leaves while guest merge is pending", async () => {
    const merge = deferred<void>(); boundary.merge.mockReturnValue(merge.promise);
    open(); fillPassword(); submitPassword();
    await waitFor(() => expect(boundary.merge).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("link", { name: "Tạo tài khoản" }));
    await screen.findByRole("heading", { name: "Đăng ký đã chọn" });
    await act(async () => merge.resolve());
    expect(screen.getByLabelText("Current destination")).toHaveTextContent("/register");
    expect(screen.getByRole("heading", { name: "Đăng ký đã chọn" })).toBeVisible();
  });

  it("still dispatches fetchCart after guest merge finishes when the customer left login early", async () => {
    const merge = deferred<void>(); boundary.merge.mockReturnValue(merge.promise);
    const store = configureStore({
      reducer: {
        user: userReducer,
        cartReads: (count: number = 0, action: { type: string }) => action.type === "cart/testRead" ? count + 1 : count,
      },
    });
    store.dispatch(logout());
    render(<Provider store={store}><MemoryRouter initialEntries={["/login"]}><LocationProbe /><LoginRoutes /></MemoryRouter></Provider>);
    fillPassword(); submitPassword();
    await waitFor(() => expect(boundary.merge).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("link", { name: "Tạo tài khoản" }));
    await screen.findByRole("heading", { name: "Đăng ký đã chọn" });
    expect(store.getState().cartReads).toBe(0);
    await act(async () => merge.resolve());
    expect(store.getState().cartReads).toBe(1);
    expect(screen.getByLabelText("Current destination")).toHaveTextContent("/register");
  });

  it("skips fetching the customer cart on admin routes even when a customer session exists", async () => {
    const store = configureStore({
      reducer: {
        user: userReducer,
        admin: () => ({ adminInfo: null }),
        cartReads: (count: number = 0, action: { type: string }) => action.type === "cart/testRead" ? count + 1 : count,
      },
    });
    store.dispatch(setUser(session));
    window.history.replaceState(null, "", "/admin");
    const adminView = render(<Provider store={store}><App /></Provider>);
    await act(async () => { await Promise.resolve(); });
    expect(store.getState().cartReads).toBe(0);
    adminView.unmount();

    window.history.replaceState(null, "", "/");
    render(<Provider store={store}><App /></Provider>);
    await waitFor(() => expect(store.getState().cartReads).toBe(1));
  });

  it("releases the submit guard after rejected credentials without clearing the customer's inputs", async () => {
    boundary.password.mockResolvedValueOnce({ data: { EC: 1, DT: null, EM: "Thông tin đăng nhập không đúng" } }).mockResolvedValue(receipt());
    open(); fillPassword(); submitPassword();
    expect(await screen.findByRole("alert")).toHaveTextContent("Thông tin đăng nhập không đúng");
    expect(screen.getByRole("textbox", { name: "Email hoặc số điện thoại" })).toHaveValue("customer@example.com");
    expect(screen.getByLabelText("Mật khẩu")).toHaveValue("synthetic-password");
    // The rejected request shows its message first; the guard is released right after that.
    await waitFor(() => expect(screen.getByRole("button", { name: "Đăng nhập" })).toBeEnabled());
    submitPassword();
    expect(await screen.findByRole("heading", { name: "Trang chủ sau đăng nhập" })).toBeVisible();
    expect(boundary.password).toHaveBeenCalledTimes(2);
  });

  it.each([
    { pathname: "https://evil.invalid/cart", search: "", hash: "" },
    { pathname: "//evil.invalid/cart", search: "", hash: "" },
    { pathname: "/\\evil.invalid/cart", search: "", hash: "" },
    { pathname: "/admin", search: "", hash: "" },
    { pathname: "/login", search: "", hash: "" },
    { pathname: "/register", search: "", hash: "" },
  ])("falls back home for unsafe or non-customer return destination $pathname", async from => {
    open("/login", { from }); fillPassword(); submitPassword();
    expect(await screen.findByRole("heading", { name: "Trang chủ sau đăng nhập" })).toBeVisible();
    expect(screen.getByLabelText("Current destination")).toHaveTextContent(/^\/$/);
  });

  it.each([
    ["/user-account/111", "/user-account/7", "Hồ sơ đã yêu cầu"],
    ["/orders/user/111?tab=1", "/orders/user/7?tab=1", "Danh sách đơn đã yêu cầu"],
  ])("rewrites account-scoped return path %s to the newly signed-in user %s", async (stalePath, expectedPath, heading) => {
    const [pathname, query = ""] = stalePath.split("?");
    open("/login", { from: { pathname, search: query ? `?${query}` : "", hash: "" } });
    fillPassword(); submitPassword();
    expect(await screen.findByRole("heading", { name: heading })).toBeVisible();
    expect(screen.getByLabelText("Current destination")).toHaveTextContent(expectedPath);
  });

  it("clears a stale user slice error when opening the login screen", () => {
    const store = configureStore({ reducer: { user: userReducer } });
    store.dispatch({ type: "user/login/pending", meta: { requestId: "old" } });
    store.dispatch({ type: "user/login/rejected", meta: { requestId: "old", aborted: false }, payload: "Lỗi phiên trước" });
    expect(store.getState().user.error).toBe("Lỗi phiên trước");
    render(<Provider store={store}><MemoryRouter initialEntries={["/login"]}><LoginRoutes /></MemoryRouter></Provider>);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(store.getState().user.error).toBeNull();
  });
});
