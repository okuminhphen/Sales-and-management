import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { toast } from "react-toastify";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import NotificationInbox from "../../../src/components/NotificationInbox/NotificationInbox";
import {
  getMyNotifications,
  getUnreadNotificationCount,
  markNotificationRead,
  type NotificationDto,
} from "../../../src/services/notificationService";
import { resetUserActivity } from "../../../src/utils/userActivity";

vi.mock("../../../src/services/notificationService", () => ({
  getMyNotifications: vi.fn(),
  getUnreadNotificationCount: vi.fn(),
  markNotificationRead: vi.fn(),
}));
vi.mock("react-toastify", () => ({
  toast: { info: vi.fn(), error: vi.fn(), success: vi.fn() },
}));

const LocationProbe = () => {
  const { pathname, search } = useLocation();
  return <output aria-label="location">{pathname}{search}</output>;
};

const makeRow = (overrides: Partial<NotificationDto> = {}): NotificationDto => ({
  id: "1",
  type: "order_new",
  title: "Đơn hàng mới #ORD-42",
  content: "Khách vừa đặt đơn hàng mới.",
  readAt: null,
  createdAt: "2026-12-25T08:00:00.000Z",
  order: { id: "42", code: "ORD-42" },
  ...overrides,
});

const listReply = (rows: NotificationDto[]) => ({
  data: { EC: 0, EM: "ok", DT: rows, pagination: { nextCursor: null } },
});

const setVisibility = (state: DocumentVisibilityState) => {
  Object.defineProperty(document, "visibilityState", { configurable: true, value: state });
  document.dispatchEvent(new Event("visibilitychange"));
};

describe("NotificationInbox order alerts, polling, and navigation (spec 039)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    resetUserActivity();
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
  });

  afterEach(() => {
    vi.useRealTimers();
    resetUserActivity();
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
  });

  it("shows unread count, caps badge at 99+, and does not toast on initial load", async () => {
    vi.mocked(getUnreadNotificationCount).mockResolvedValueOnce(125);
    render(<MemoryRouter><NotificationInbox scope="admin" sessionKey="/admin:1" /></MemoryRouter>);

    const button = await screen.findByRole("button", { name: "Thông báo, 125 chưa đọc" });
    expect(button).toHaveTextContent("99+");
    expect(toast.info).not.toHaveBeenCalled();
  });

  it("polls every 60s, announces admin increase once, pauses when hidden, resumes on return, avoids overlap, and keeps count on error", async () => {
    vi.useFakeTimers();
    let releaseSlow!: (value: number) => void;
    vi.mocked(getUnreadNotificationCount)
      .mockResolvedValueOnce(2)
      .mockResolvedValueOnce(4)
      .mockResolvedValueOnce(4)
      .mockRejectedValueOnce(new Error("503"))
      .mockImplementationOnce(() => new Promise((resolve) => { releaseSlow = resolve; }))
      .mockResolvedValueOnce(5);

    const { container } = render(<MemoryRouter><NotificationInbox scope="admin" sessionKey="/admin:1" /></MemoryRouter>);

    await act(async () => { await Promise.resolve(); });
    expect(screen.getByRole("button", { name: "Thông báo, 2 chưa đọc" })).toBeInTheDocument();
    expect(toast.info).not.toHaveBeenCalled();

    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(screen.getByRole("button", { name: "Thông báo, 4 chưa đọc" })).toBeInTheDocument();
    expect(toast.info).toHaveBeenCalledTimes(1);
    expect(toast.info).toHaveBeenCalledWith("Có đơn mới");
    expect(container.querySelector('[aria-live="polite"]')).toHaveTextContent(/Có đơn mới/);

    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(toast.info).toHaveBeenCalledTimes(1);

    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(screen.getByRole("button", { name: "Thông báo, 4 chưa đọc" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(getUnreadNotificationCount).toHaveBeenCalledTimes(5);
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(getUnreadNotificationCount).toHaveBeenCalledTimes(5); // no overlapping request
    await act(async () => { releaseSlow(4); await Promise.resolve(); });

    act(() => { setVisibility("hidden"); });
    await act(async () => { await vi.advanceTimersByTimeAsync(180_000); });
    expect(getUnreadNotificationCount).toHaveBeenCalledTimes(5);

    await act(async () => { setVisibility("visible"); await Promise.resolve(); await Promise.resolve(); });
    expect(getUnreadNotificationCount).toHaveBeenCalledTimes(6);
    expect(screen.getByRole("button", { name: "Thông báo, 5 chưa đọc" })).toBeInTheDocument();
    expect(toast.info).toHaveBeenCalledTimes(2);
  });

  it("stops polling immediately on logout (enabled=false) and on session expiry", async () => {
    vi.useFakeTimers();
    vi.mocked(getUnreadNotificationCount).mockResolvedValue(2);

    const { rerender } = render(<MemoryRouter><NotificationInbox enabled scope="admin" sessionKey="/admin:1" /></MemoryRouter>);
    await act(async () => { await Promise.resolve(); });
    expect(getUnreadNotificationCount).toHaveBeenCalledTimes(1);

    rerender(<MemoryRouter><NotificationInbox enabled={false} scope="admin" sessionKey="/admin:1" /></MemoryRouter>);
    await act(async () => { await vi.advanceTimersByTimeAsync(180_000); setVisibility("visible"); await Promise.resolve(); });
    expect(getUnreadNotificationCount).toHaveBeenCalledTimes(1);

    rerender(<MemoryRouter><NotificationInbox enabled scope="admin" sessionKey="/admin:2" /></MemoryRouter>);
    await act(async () => { await Promise.resolve(); });
    expect(getUnreadNotificationCount).toHaveBeenCalledTimes(2);

    act(() => { window.dispatchEvent(new CustomEvent("sales:session-expired", { detail: { scope: "admin" } })); });
    await act(async () => { await vi.advanceTimersByTimeAsync(180_000); setVisibility("visible"); await Promise.resolve(); });
    expect(getUnreadNotificationCount).toHaveBeenCalledTimes(2);
  });

  it("distinguishes unread items with text, decrements count on read, and navigates via Xem đơn on both customer and admin (even if markRead fails)", async () => {
    vi.mocked(getUnreadNotificationCount).mockResolvedValue(3);
    vi.mocked(getMyNotifications).mockResolvedValue(listReply([
      makeRow({ id: "1", title: "Đơn 42", order: { id: "42", code: "ORD-42" }, readAt: null }),
      makeRow({ id: "2", title: "Hệ thống", order: null, readAt: "2026-12-25T09:00:00.000Z" }),
    ]) as never);
    vi.mocked(markNotificationRead)
      .mockResolvedValueOnce({ data: { EC: 0, EM: "ok", DT: { notificationId: "1", alreadyRead: false } } } as never)
      .mockRejectedValueOnce(new Error("mark failed"));

    const customerView = render(
      <MemoryRouter initialEntries={["/"]}>
        <NotificationInbox scope="customer" sessionKey="/s/shop-a:customer:5" />
        <LocationProbe />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Thông báo, 3 chưa đọc" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Chưa đọc")).toBeVisible();
    expect(within(dialog).getByText("Đã đọc")).toBeVisible();
    expect(within(dialog).getAllByRole("button", { name: "Xem đơn" })).toHaveLength(1);

    fireEvent.click(within(dialog).getByRole("button", { name: "Xem đơn" }));
    await waitFor(() => expect(screen.getByLabelText("location")).toHaveTextContent("/orders/details/42"));
    expect(markNotificationRead).toHaveBeenCalledWith("customer", "1");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Thông báo, 2 chưa đọc" })).toBeInTheDocument();
    customerView.unmount();

    render(
      <MemoryRouter initialEntries={["/admin"]}>
        <NotificationInbox scope="admin" sessionKey="/stores/7:admin:9" />
        <LocationProbe />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Thông báo, 3 chưa đọc" }));
    fireEvent.click(await screen.findByRole("button", { name: "Xem đơn" }));
    await waitFor(() => expect(screen.getByLabelText("location")).toHaveTextContent("/admin?tab=orders&order=42"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("isolates unread count and in-flight responses between two shops", async () => {
    let resolveShop1!: (value: number) => void;
    vi.mocked(getUnreadNotificationCount)
      .mockImplementationOnce(() => new Promise((resolve) => { resolveShop1 = resolve; }))
      .mockResolvedValueOnce(1);

    const { rerender } = render(
      <MemoryRouter><NotificationInbox scope="admin" sessionKey="/stores/1:admin:9" /></MemoryRouter>,
    );
    rerender(
      <MemoryRouter><NotificationInbox scope="admin" sessionKey="/stores/2:admin:9" /></MemoryRouter>,
    );

    expect(await screen.findByRole("button", { name: "Thông báo, 1 chưa đọc" })).toBeInTheDocument();
    await act(async () => { resolveShop1(99); await Promise.resolve(); });
    expect(screen.getByRole("button", { name: "Thông báo, 1 chưa đọc" })).toBeInTheDocument();
    expect(toast.info).not.toHaveBeenCalled();
  });
});
