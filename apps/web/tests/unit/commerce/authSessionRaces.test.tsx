import { configureStore } from "@reduxjs/toolkit";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const boundary = vi.hoisted(() => ({
  createChallenge: vi.fn(),
  verifyChallenge: vi.fn(),
  loginWithGoogle: vi.fn(),
  loginAdmin: vi.fn(),
}));
vi.mock("../../../src/config/auth", () => ({
  EMAIL_VERIFICATION_ENABLED: true,
  GOOGLE_OAUTH_ENABLED: false,
  RECAPTCHA_ENABLED: false,
}));
vi.mock("react-google-recaptcha-v3", () => ({
  useGoogleReCaptcha: () => ({ executeRecaptcha: undefined }),
}));
vi.mock("../../../src/services/authService", () => ({
  createEmailVerificationChallenge: boundary.createChallenge,
  verifyEmailChallenge: boundary.verifyChallenge,
  loginWithGoogle: boundary.loginWithGoogle,
  loginAdmin: boundary.loginAdmin,
}));
vi.mock("react-toastify", () => ({
  toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));

import Register from "../../../src/components/Register/Register";
import adminReducer, { loginAdmin, logoutAdmin } from "../../../src/store/slices/adminSlice";
import userReducer from "../../../src/store/slices/userSlice";

describe("Register OTP reset and adminSlice login race guard (FE-21)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
  });

  afterEach(() => {
    sessionStorage.clear();
  });

  it("clears a previously typed OTP when returning to edit email and requesting a new challenge", async () => {
    boundary.createChallenge
      .mockResolvedValueOnce({ data: { EC: 0, DT: { challengeId: "c1", resendAfterSeconds: 60 } } })
      .mockResolvedValueOnce({ data: { EC: 0, DT: { challengeId: "c2", resendAfterSeconds: 60 } } });

    const store = configureStore({ reducer: { user: userReducer } });
    render(<Provider store={store}><MemoryRouter><Register /></MemoryRouter></Provider>);

    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "first@example.test" } });
    fireEvent.change(screen.getByLabelText("Số điện thoại"), { target: { value: "0901234567" } });
    fireEvent.change(screen.getByLabelText("Tên người dùng"), { target: { value: "lan_shop" } });
    fireEvent.change(screen.getByLabelText("Mật khẩu"), { target: { value: "StrongPass123" } });
    fireEvent.change(screen.getByLabelText("Nhập lại mật khẩu"), { target: { value: "StrongPass123" } });
    fireEvent.click(screen.getByTestId("request-otp-btn"));

    const firstOtp = await screen.findByTestId("otp-input");
    fireEvent.change(firstOtp, { target: { value: "123456" } });
    expect(firstOtp).toHaveValue("123456");

    fireEvent.click(screen.getByTestId("back-to-form-btn"));
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "second@example.test" } });
    fireEvent.click(screen.getByTestId("request-otp-btn"));

    const nextOtp = await screen.findByTestId("otp-input");
    expect(nextOtp).toHaveValue("");
  });

  it("ignores a stale loginAdmin fulfillment that resolves after logoutAdmin", async () => {
    let resolveLogin!: (value: unknown) => void;
    boundary.loginAdmin.mockImplementationOnce(() => new Promise((resolve) => { resolveLogin = resolve; }));

    const store = configureStore({ reducer: { admin: adminReducer } });
    const pending = store.dispatch(loginAdmin({ username: "admin", password: "secret" }));
    store.dispatch(logoutAdmin());

    await act(async () => {
      resolveLogin({
        data: {
          EC: 0,
          EM: "OK",
          DT: {
            token: "stale-admin-token",
            accountId: "1",
            adminId: "1",
            employeeId: null,
            role: "SUPER_ADMIN",
            branchId: null,
          },
        },
      });
      await pending;
    });

    expect(store.getState().admin.isAuthenticated).toBe(false);
    expect(store.getState().admin.adminInfo).toBeNull();
    expect(sessionStorage.getItem("adminToken")).toBeNull();
    expect(sessionStorage.getItem("adminInfo")).toBeNull();
  });
});
