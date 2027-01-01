import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import Navigation from "../../../src/components/Navigation/Nav";
import MainLayout from "../../../src/layouts/MainLayout";
import { getMyNotifications, getUnreadNotificationCount, markNotificationRead } from "../../../src/services/notificationService";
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

vi.mock("../../../src/services/notificationService", () => ({
  getMyNotifications: vi.fn(),
  getUnreadNotificationCount: vi.fn(),
  markNotificationRead: vi.fn(),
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
    vi.mocked(getMyNotifications).mockReset();
    vi.mocked(getUnreadNotificationCount).mockReset();
    vi.mocked(getUnreadNotificationCount).mockResolvedValue(0);
    vi.mocked(markNotificationRead).mockReset();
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

  it("portals NotificationInbox outside the sticky header and keeps the mobile menu open until the dialog closes", async () => {
    mocks.state.user.currentUser = {
      userId: "12",
      userRole: { name: "CUSTOMER" },
    };
    vi.mocked(getMyNotifications).mockResolvedValueOnce({
      data: {
        EC: 0,
        EM: "OK",
        DT: [{
          id: "1",
          type: "order_updated",
          title: "Đơn mới",
          content: "Đơn hàng đã xác nhận",
          readAt: null,
          createdAt: "2026-12-25T08:00:00.000Z",
        }],
        pagination: { nextCursor: null },
      },
    } as never);

    render(
      <MemoryRouter>
        <MainLayout>
          <p>Nội dung chính</p>
        </MainLayout>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Mở menu" }));
    expect(screen.getByRole("button", { name: "Đóng menu" })).toHaveAttribute("aria-expanded", "true");

    fireEvent.click(screen.getByRole("button", { name: "Thông báo" }));
    const dialog = await screen.findByRole("dialog", { name: "Thông báo của bạn" });
    expect(await screen.findByText("Đơn mới")).toBeVisible();

    const header = document.querySelector(".hs-store-shell__header")!;
    expect(header.contains(dialog)).toBe(false);
    expect(document.body.contains(dialog)).toBe(true);

    fireEvent.mouseDown(dialog);
    expect(screen.getByRole("button", { name: "Đóng menu" })).toHaveAttribute("aria-expanded", "true");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Đóng menu" })).toHaveAttribute("aria-expanded", "true");

    fireEvent.keyDown(document, { key: "Escape" });
    const menuButton = screen.getByRole("button", { name: "Mở menu" });
    expect(menuButton).toHaveAttribute("aria-expanded", "false");
    expect(menuButton).toHaveFocus();
  });

  it("shows unread notification indicator and accessible label on both bell and mobile menu button", async () => {
    mocks.state.user.currentUser = {
      userId: "12",
      userRole: { name: "CUSTOMER" },
    };
    vi.mocked(getUnreadNotificationCount).mockResolvedValue(3);
    vi.mocked(getMyNotifications).mockResolvedValueOnce({
      data: {
        EC: 0,
        EM: "OK",
        DT: [{
          id: "1",
          type: "order_updated",
          title: "Đơn đã xác nhận",
          content: "Đơn #ORD-1 đã được xác nhận",
          readAt: null,
          createdAt: "2026-12-25T08:00:00.000Z",
          order: { id: "88", code: "ORD-1" },
        }],
        pagination: { nextCursor: null },
      },
    } as never);
    vi.mocked(markNotificationRead).mockResolvedValueOnce({
      data: { EC: 0, EM: "OK", DT: { notificationId: "1", alreadyRead: false } },
    } as never);

    render(
      <MemoryRouter>
        <Navigation />
      </MemoryRouter>,
    );

    const bell = await screen.findByRole("button", { name: "Thông báo, 3 chưa đọc" });
    expect(bell).toHaveTextContent("3");
    const menuBtn = await screen.findByRole("button", { name: "Mở menu, 3 thông báo chưa đọc" });
    expect(menuBtn.querySelector(".hs-store-nav__menu-unread")).toBeInTheDocument();

    fireEvent.click(menuBtn);
    expect(screen.getByRole("button", { name: "Đóng menu, 3 thông báo chưa đọc" })).toBeInTheDocument();

    fireEvent.click(bell);
    fireEvent.click(await screen.findByRole("button", { name: "Đánh dấu đã đọc" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Thông báo, 2 chưa đọc" })).toBeInTheDocument());
    expect(await screen.findByRole("button", { name: "Đóng menu, 2 thông báo chưa đọc" })).toBeInTheDocument();
  });
});
