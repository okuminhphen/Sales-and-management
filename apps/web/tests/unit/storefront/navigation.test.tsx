import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import Navigation from "../../../src/components/Navigation/Nav";
import { logoutUser } from "../../../src/services/userService";

const mocks = vi.hoisted(() => ({
  dispatch: vi.fn(),
  state: {
    cart: { cartItems: [{ quantity: 1 }, { quantity: 2 }], totalQuantity: 3 },
    user: {
      currentUser: null as null | {
        userId: string;
        userRole: { name: string };
      },
    },
  },
}));

vi.mock("../../../src/store/hooks", () => ({
  useAppDispatch: () => mocks.dispatch,
  useAppSelector: (selector: (state: typeof mocks.state) => unknown) =>
    selector(mocks.state),
}));

vi.mock("react-redux", () => ({
  useDispatch: () => mocks.dispatch,
  useSelector: (selector: (state: typeof mocks.state) => unknown) =>
    selector(mocks.state),
}));

vi.mock("../../../src/services/userService", () => ({
  logoutUser: vi.fn(),
}));

function LocationProbe() {
  const location = useLocation();
  return <output aria-label="Đường dẫn hiện tại">{location.pathname}{location.search}</output>;
}

describe("Storefront navigation", () => {
  beforeEach(() => {
    sessionStorage.clear();
    mocks.dispatch.mockClear();
    mocks.state.user.currentUser = null;
    vi.mocked(logoutUser).mockReset();
  });

  it("exposes primary destinations and named customer actions", () => {
    render(
      <MemoryRouter>
        <Navigation />
      </MemoryRouter>,
    );

    expect(screen.getByRole("navigation", { name: "Điều hướng chính" }))
      .toBeVisible();
    expect(screen.getByRole("link", { name: "Trang chủ" })).toHaveAttribute(
      "href",
      "/",
    );
    expect(screen.getByRole("link", { name: "Sản phẩm" })).toHaveAttribute(
      "href",
      "/products",
    );
    expect(screen.getByRole("button", { name: "Tìm kiếm" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(screen.getByRole("button", { name: "Tài khoản" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Giỏ hàng, 3 sản phẩm" }))
      .toHaveAttribute("href", "/cart");
  });

  it("submits search through the products query and closes with Escape", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <Navigation />
        <LocationProbe />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Tìm kiếm" }));
    const searchInput = screen.getByRole("searchbox", {
      name: "Từ khóa sản phẩm",
    });
    fireEvent.change(searchInput, { target: { value: "áo sơ mi" } });
    fireEvent.submit(searchInput.closest("form") as HTMLFormElement);

    expect(screen.getByLabelText("Đường dẫn hiện tại")).toHaveTextContent(
      "/products?search=%C3%A1o%20s%C6%A1%20mi",
    );

    fireEvent.click(screen.getByRole("button", { name: "Tìm kiếm" }));
    expect(screen.getByRole("searchbox", { name: "Từ khóa sản phẩm" }))
      .toBeVisible();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("searchbox", { name: "Từ khóa sản phẩm" }))
      .not.toBeInTheDocument();
  });

  it("uses disclosure navigation semantics without claiming an ARIA menu pattern", () => {
    render(
      <MemoryRouter>
        <Navigation />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Tài khoản" }));

    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Đăng nhập" })).toHaveAttribute(
      "href",
      "/login",
    );
  });

  it("keeps the local session when the logout request fails", async () => {
    mocks.state.user.currentUser = {
      userId: "12",
      userRole: { name: "CUSTOMER" },
    };
    vi.mocked(logoutUser).mockRejectedValueOnce(new Error("network unavailable"));

    render(
      <MemoryRouter initialEntries={["/"]}>
        <Navigation />
        <LocationProbe />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Tài khoản" }));
    fireEvent.click(screen.getByRole("button", { name: "Đăng xuất" }));

    await waitFor(() => expect(logoutUser).toHaveBeenCalledOnce());
    expect(mocks.dispatch).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Đường dẫn hiện tại")).toHaveTextContent("/");
  });
});
