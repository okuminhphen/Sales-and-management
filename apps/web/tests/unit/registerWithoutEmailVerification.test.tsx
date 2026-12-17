import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mockNavigate = vi.fn();
const mockDispatch = vi.fn();

vi.mock("react-router-dom", () => ({
  Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
  useNavigate: () => mockNavigate,
  useLocation: () => ({ state: undefined }),
}));
vi.mock("../../src/store/hooks", () => ({ useAppDispatch: () => mockDispatch }));
vi.mock("react-google-recaptcha-v3", () => ({
  useGoogleReCaptcha: () => ({ executeRecaptcha: undefined }),
}));
vi.mock("../../src/config/auth", () => ({
  EMAIL_VERIFICATION_ENABLED: false,
  GOOGLE_OAUTH_ENABLED: false,
  RECAPTCHA_ENABLED: false,
}));
vi.mock("../../src/components/Auth/GoogleOAuthButton", () => ({
  GoogleOAuthButton: () => null,
}));
vi.mock("../../src/services/authService", () => ({
  createEmailVerificationChallenge: vi.fn(),
  verifyEmailChallenge: vi.fn(),
  loginWithGoogle: vi.fn(),
}));
vi.mock("../../src/services/userService", () => ({ registerNewUser: vi.fn() }));
vi.mock("react-toastify", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

import Register from "../../src/components/Register/Register";
import * as authService from "../../src/services/authService";
import * as userService from "../../src/services/userService";

describe("Register local development flow", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("registers directly without reCAPTCHA, Resend, or OTP when email verification is disabled", async () => {
    vi.mocked(userService.registerNewUser).mockResolvedValue({
      data: { EC: 0, EM: "Register successfully", DT: {} },
    } as never);

    render(<Register />);
    fireEvent.change(screen.getByPlaceholderText("Email"), {
      target: { value: "local@example.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Phone"), {
      target: { value: "0901234567" },
    });
    fireEvent.change(screen.getByPlaceholderText("Username"), {
      target: { value: "local-user" },
    });
    fireEvent.change(screen.getByPlaceholderText("Password"), {
      target: { value: "password123" },
    });
    fireEvent.change(screen.getByPlaceholderText("Confirm Password"), {
      target: { value: "password123" },
    });

    fireEvent.click(screen.getByTestId("request-otp-btn"));

    await waitFor(() => {
      expect(userService.registerNewUser).toHaveBeenCalledWith(
        "local@example.com",
        "0901234567",
        "local-user",
        "password123",
        undefined,
      );
      expect(mockNavigate).toHaveBeenCalledWith("/login", { state: undefined });
    });
    expect(authService.createEmailVerificationChallenge).not.toHaveBeenCalled();
    expect(authService.verifyEmailChallenge).not.toHaveBeenCalled();
    expect(screen.queryByTestId("otp-input")).not.toBeInTheDocument();
  });
});
