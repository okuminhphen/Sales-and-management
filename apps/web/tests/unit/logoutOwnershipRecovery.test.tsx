import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ dispatch: vi.fn(), logout: vi.fn(), toast: vi.fn(), state: { cart: { totalQuantity: 0 }, user: { currentUser: { userId: "7", userRole: { name: "CUSTOMER" } } } } }));
vi.mock("../../src/store/hooks", () => ({ useAppDispatch: () => mocks.dispatch, useAppSelector: (selector: (state: typeof mocks.state) => unknown) => selector(mocks.state) }));
vi.mock("../../src/services/userService", () => ({ logoutUser: mocks.logout }));
vi.mock("react-toastify", () => ({ toast: { error: mocks.toast } }));
import Navigation from "../../src/components/Navigation/Nav";

function deferred() { let resolve!: (value: unknown) => void; let reject!: (error: Error) => void; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }
function Probe() { const location = useLocation(); return <output aria-label="Current route">{location.pathname}</output>; }
const app = () => <MemoryRouter initialEntries={["/products"]}><Navigation /><Probe /></MemoryRouter>;
const startLogout = () => { fireEvent.click(screen.getByRole("button", { name: "Tài khoản" })); fireEvent.click(screen.getByRole("button", { name: "Đăng xuất" })); };

describe("logout intent belongs to the issuing session", () => {
  beforeEach(() => { vi.clearAllMocks(); sessionStorage.clear(); sessionStorage.setItem("token", "customer-seven"); mocks.state.user.currentUser = { userId: "7", userRole: { name: "CUSTOMER" } }; });

  it("sends one logout when the user clicks twice before a render", async () => {
    const pending = deferred(); mocks.logout.mockReturnValue(pending.promise);
    render(app()); fireEvent.click(screen.getByRole("button", { name: "Tài khoản" }));
    const button = screen.getByRole("button", { name: "Đăng xuất" });
    act(() => { button.click(); button.click(); });
    expect(mocks.logout).toHaveBeenCalledTimes(1);
    await act(async () => { pending.resolve({}); });
  });

  it("does not log out a newly signed-in customer when the old logout response arrives", async () => {
    const pending = deferred(); mocks.logout.mockReturnValueOnce(pending.promise);
    const view = render(app()); startLogout();
    sessionStorage.setItem("token", "customer-eight");
    mocks.state.user.currentUser = { userId: "8", userRole: { name: "CUSTOMER" } }; view.rerender(app());
    await act(async () => { pending.resolve({}); });
    expect(mocks.dispatch).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Current route")).toHaveTextContent("/products");
    expect(sessionStorage.getItem("token")).toBe("customer-eight");
  });

  it("retains the session on failure and allows one explicit retry", async () => {
    const pending = deferred(); mocks.logout.mockReturnValueOnce(pending.promise).mockResolvedValueOnce({});
    render(app()); startLogout();
    await act(async () => { pending.reject(new Error("503")); });
    expect(mocks.dispatch).not.toHaveBeenCalled();
    expect(sessionStorage.getItem("token")).toBe("customer-seven");
    expect(mocks.toast).toHaveBeenCalledOnce();
    await act(async () => { screen.getByRole("button", { name: "Đăng xuất" }).click(); });
    expect(mocks.logout).toHaveBeenCalledTimes(2);
    expect(mocks.dispatch).toHaveBeenCalledOnce();
    expect(screen.getByLabelText("Current route")).toHaveTextContent("/login");
  });
});
