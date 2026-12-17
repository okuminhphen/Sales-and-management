import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import Login from "../../../src/components/Login/Login";

const mocks = vi.hoisted(() => ({
  dispatch: vi.fn(),
  state: { user: { error: null, loading: false } },
}));

vi.mock("../../../src/store/hooks", () => ({
  useAppDispatch: () => mocks.dispatch,
  useAppSelector: (selector: (state: typeof mocks.state) => unknown) => selector(mocks.state),
}));

vi.mock("react-redux", () => ({
  useDispatch: () => mocks.dispatch,
  useSelector: (selector: (state: typeof mocks.state) => unknown) => selector(mocks.state),
}));

vi.mock("react-google-recaptcha-v3", () => ({
  useGoogleReCaptcha: () => ({ executeRecaptcha: vi.fn() }),
}));

describe("Login", () => {
  it("uses a semantic form with stable controlled inputs and inline errors", () => {
    render(<MemoryRouter><Login /></MemoryRouter>);

    expect(screen.getByRole("heading", { level: 1, name: "Đăng nhập" })).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Email hoặc số điện thoại" })).toHaveValue("");
    fireEvent.click(screen.getByRole("button", { name: "Đăng nhập" }));
    expect(screen.getByText("Vui lòng nhập email hoặc số điện thoại.")).toHaveAttribute("role", "alert");
    expect(screen.getByRole("link", { name: "Tạo tài khoản" })).toHaveAttribute("href", "/register");
  });
});

