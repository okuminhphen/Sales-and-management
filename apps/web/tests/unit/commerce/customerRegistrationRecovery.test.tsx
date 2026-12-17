import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Login from "../../../src/components/Login/Login";
import Register from "../../../src/components/Register/Register";
import PrivateRoutes from "../../../src/routes/PrivateRoutes";
import userReducer, { logout } from "../../../src/store/slices/userSlice";

const boundary = vi.hoisted(() => ({ login: vi.fn(), register: vi.fn(), challenge: vi.fn(), verify: vi.fn() }));
vi.mock("../../../src/config/auth", () => ({ RECAPTCHA_ENABLED: false, EMAIL_VERIFICATION_ENABLED: true, GOOGLE_OAUTH_ENABLED: false }));
vi.mock("react-google-recaptcha-v3", () => ({ useGoogleReCaptcha: () => ({}) }));
vi.mock("../../../src/services/userService", () => ({ loginUser: boundary.login, registerNewUser: boundary.register, updateUserById: vi.fn(), updatePasswordById: vi.fn() }));
vi.mock("../../../src/services/authService", () => ({ createEmailVerificationChallenge: boundary.challenge, verifyEmailChallenge: boundary.verify, loginWithGoogle: vi.fn() }));
vi.mock("../../../src/services/guestCartMerge", () => ({ mergeGuestCart: async () => {} }));
vi.mock("../../../src/store/slices/cartSlice", () => ({ fetchCart: () => ({ type: "audit/readCart" }) }));
vi.mock("../../../src/components/Auth/GoogleOAuthButton", () => ({ GoogleOAuthButton: () => null }));
vi.mock("react-toastify", () => ({ toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn() } }));

function Destination() { const location = useLocation(); return <output aria-label="Destination">{location.pathname}{location.search}{location.hash}</output>; }
function open(path: string, state?: unknown) {
  const store = configureStore({ reducer: { user: userReducer } }); store.dispatch(logout());
  render(<Provider store={store}><MemoryRouter initialEntries={[{ pathname: path.split(/[?#]/)[0], search: path.includes("?") ? `?${path.split("?")[1].split("#")[0]}` : "", hash: path.includes("#") ? `#${path.split("#")[1]}` : "", state }]}><Destination /><Routes>
    <Route path="/login" element={<Login />} /><Route path="/register" element={<Register />} />
    <Route element={<PrivateRoutes />}><Route path="/payment" element={<h1>Checkout</h1>} /></Route>
    <Route path="/" element={<h1>Home</h1>} />
  </Routes></MemoryRouter></Provider>);
}
function fillRegistration(phone = "0901234567") {
  fireEvent.change(screen.getByPlaceholderText("Email"), { target: { value: "audit@example.test" } });
  fireEvent.change(screen.getByPlaceholderText("Phone"), { target: { value: phone } });
  fireEvent.change(screen.getByPlaceholderText("Username"), { target: { value: "audit" } });
  fireEvent.change(screen.getByPlaceholderText("Password"), { target: { value: "valid-password" } });
  fireEvent.change(screen.getByPlaceholderText("Confirm Password"), { target: { value: "valid-password" } });
}
beforeEach(() => {
  vi.clearAllMocks(); sessionStorage.clear();
  boundary.challenge.mockResolvedValue({ data: { EC: 0, DT: { challengeId: "fixture-challenge", resendAfterSeconds: 60, expiresInSeconds: 300 } } });
  boundary.verify.mockResolvedValue({ data: { EC: 0, DT: { verificationToken: "fixture-verification" } } });
  boundary.register.mockResolvedValue({ data: { EC: 0, DT: { accountId: "9", customerId: "7" } } });
  boundary.login.mockResolvedValue({ data: { EC: 0, DT: { userId: "7", customerId: "7", accountId: "9", token: "fixture-token", email: "audit@example.test", userRole: { name: "CUSTOMER" } } } });
});

describe("Customer audit identity journeys", () => {
  it("returns a newly registered shopper to the checkout that required login", async () => {
    open("/payment?source=cart#address");
    fireEvent.click(await screen.findByRole("link", { name: /Tạo tài khoản/ }));
    fillRegistration(); fireEvent.click(screen.getByTestId("request-otp-btn"));
    fireEvent.change(await screen.findByTestId("otp-input"), { target: { value: "123456" } });
    fireEvent.click(screen.getByTestId("verify-otp-btn"));
    await screen.findByRole("heading", { name: "Đăng nhập" });
    fireEvent.change(screen.getByRole("textbox", { name: "Email hoặc số điện thoại" }), { target: { value: "audit@example.test" } });
    fireEvent.change(screen.getByLabelText("Mật khẩu"), { target: { value: "valid-password" } });
    fireEvent.submit(screen.getByRole("button", { name: "Đăng nhập" }).closest("form")!);
    await waitFor(() => expect(boundary.login).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByLabelText("Destination")).toHaveTextContent("/payment?source=cart#address"));
  });

  it("rejects an alphabetic phone before issuing an OTP challenge", async () => {
    open("/register"); fillRegistration("abcdefghij"); fireEvent.click(screen.getByTestId("request-otp-btn"));
    await act(async () => { await Promise.resolve(); });
    expect(boundary.challenge).not.toHaveBeenCalled();
    expect(screen.queryByTestId("otp-input")).not.toBeInTheDocument();
  });

  it("preserves checkout when returning to login before completing registration", async () => {
    open("/payment?source=cart#address");
    fireEvent.click(await screen.findByRole("link", { name: /Tạo tài khoản/ }));
    fireEvent.click(screen.getByRole("link", { name: "Đăng nhập" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Email hoặc số điện thoại" }), { target: { value: "audit@example.test" } });
    fireEvent.change(screen.getByLabelText("Mật khẩu"), { target: { value: "valid-password" } });
    fireEvent.submit(screen.getByRole("button", { name: "Đăng nhập" }).closest("form")!);
    await waitFor(() => expect(screen.getByLabelText("Destination")).toHaveTextContent("/payment?source=cart#address"));
  });

  it.each(["//evil.invalid/cart", "/admin", "/login"])("drops unsafe return context through registration (%s)", async pathname => {
    open("/register", { from: { pathname, search: "", hash: "" } });
    fireEvent.click(screen.getByRole("link", { name: "Đăng nhập" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Email hoặc số điện thoại" }), { target: { value: "audit@example.test" } });
    fireEvent.change(screen.getByLabelText("Mật khẩu"), { target: { value: "valid-password" } });
    fireEvent.submit(screen.getByRole("button", { name: "Đăng nhập" }).closest("form")!);
    await waitFor(() => expect(screen.getByLabelText("Destination")).toHaveTextContent(/^\/$/));
  });

  it.each(["+84 (90) 123-4567", "1".repeat(30)])("allows a profile-compatible formatted registration phone (%s)", async phone => {
    open("/register"); fillRegistration(phone); fireEvent.click(screen.getByTestId("request-otp-btn"));
    expect(await screen.findByTestId("otp-input")).toBeVisible();
    expect(boundary.challenge).toHaveBeenCalledOnce();
  });
});
