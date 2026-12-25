import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockDispatch = vi.fn();
const mockNavigate = vi.fn();

vi.mock("react-router-dom", () => ({ useNavigate: () => mockNavigate, useLocation: () => ({ state: null }) }));
vi.mock("../../../src/store/hooks", () => ({
  useAppDispatch: () => mockDispatch,
  useAppSelector: (selector: (state: unknown) => unknown) => selector({ admin: { loading: false, error: null, isAuthenticated: false } }),
}));
vi.mock("../../../src/store/slices/adminSlice", () => ({
  clearAdminError: vi.fn(() => ({ type: "admin/clear" })),
  loginAdmin: vi.fn((payload) => ({ type: "admin/login", payload })),
}));

import AdminLoginPage from "../../../src/pages/AdminLoginPage/AdminLoginPage";

describe("AdminLoginPage", () => {
  beforeEach(() => vi.clearAllMocks());

  it("uses a controlled accessible form and validates empty credentials", () => {
    render(<AdminLoginPage />);
    expect(screen.getByRole("heading", { name: "Đăng nhập quản trị" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Đăng nhập" }));
    expect(screen.getByText("Vui lòng nhập tên đăng nhập")).toHaveAttribute("role", "alert");
    expect(screen.getByText("Vui lòng nhập mật khẩu")).toHaveAttribute("role", "alert");
    expect(mockDispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: "admin/login" }));
  });
});
