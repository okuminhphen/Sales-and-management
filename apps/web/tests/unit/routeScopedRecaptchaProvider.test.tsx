import { cleanup, render, screen } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(cleanup);

vi.mock("react-google-recaptcha-v3", () => ({
  GoogleReCaptchaProvider: ({
    children,
  }: PropsWithChildren<{ reCaptchaKey: string }>) => (
    <div data-testid="recaptcha-provider">{children}</div>
  ),
}));

vi.mock("../../src/config/auth", () => ({
  RECAPTCHA_SITE_KEY: "test-site-key",
}));

import { RouteScopedRecaptchaProvider } from "../../src/providers/RouteScopedRecaptchaProvider";

const renderAt = (pathname: string) =>
  render(
    <MemoryRouter initialEntries={[pathname]}>
      <RouteScopedRecaptchaProvider>
        <span>Nội dung trang</span>
      </RouteScopedRecaptchaProvider>
    </MemoryRouter>,
  );

describe("RouteScopedRecaptchaProvider", () => {
  it.each(["/", "/products", "/admin/login"])(
    "does not load reCAPTCHA outside customer auth routes: %s",
    (pathname) => {
      renderAt(pathname);

      expect(screen.getByText("Nội dung trang")).toBeInTheDocument();
      expect(screen.queryByTestId("recaptcha-provider")).not.toBeInTheDocument();
    },
  );

  it.each(["/login", "/register"])(
    "loads reCAPTCHA on customer auth route: %s",
    (pathname) => {
      renderAt(pathname);

      expect(screen.getByTestId("recaptcha-provider")).toBeInTheDocument();
    },
  );
});
