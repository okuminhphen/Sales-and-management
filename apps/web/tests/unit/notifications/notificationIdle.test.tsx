import { act, render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import NotificationInbox from "../../../src/components/NotificationInbox/NotificationInbox";
import { getUnreadNotificationCount } from "../../../src/services/notificationService";
import { resetUserActivity } from "../../../src/utils/userActivity";

vi.mock("../../../src/services/notificationService", () => ({
  getMyNotifications: vi.fn(),
  getUnreadNotificationCount: vi.fn(),
  markNotificationRead: vi.fn(),
}));
vi.mock("react-toastify", () => ({
  toast: { info: vi.fn(), error: vi.fn(), success: vi.fn() },
}));

describe("notification polling respects the 2-hour session idle deadline (spec 034 / 039)", () => {
  const expiredScopes: string[] = [];
  const onExpired = (event: Event) => {
    const scope = (event as CustomEvent<{ scope?: string }>).detail?.scope;
    if (scope) expiredScopes.push(scope);
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-01-01T00:00:00.000Z"));
    vi.resetAllMocks();
    sessionStorage.clear();
    sessionStorage.setItem("adminToken", "admin-token-1");
    sessionStorage.setItem("adminInfo", JSON.stringify({ accountId: "1", role: "STORE_OWNER" }));
    expiredScopes.length = 0;
    resetUserActivity();
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    window.addEventListener("sales:session-expired", onExpired);
    vi.mocked(getUnreadNotificationCount).mockResolvedValue(1);
  });

  afterEach(() => {
    window.removeEventListener("sales:session-expired", onExpired);
    vi.useRealTimers();
    sessionStorage.clear();
    resetUserActivity();
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
  });

  it("keeps polling at 1 hour 59 minutes without expiring the session", async () => {
    render(<MemoryRouter><NotificationInbox scope="admin" sessionKey="/admin:1" /></MemoryRouter>);
    await act(async () => { await Promise.resolve(); });
    expect(getUnreadNotificationCount).toHaveBeenCalledTimes(1);

    await act(async () => { await vi.advanceTimersByTimeAsync(119 * 60_000); });
    expect(getUnreadNotificationCount).toHaveBeenCalledTimes(120);
    expect(sessionStorage.getItem("adminToken")).toBe("admin-token-1");
    expect(expiredScopes).toEqual([]);
  });

  it("expires the session and stops sending requests once idle reaches 2 hours", async () => {
    render(<MemoryRouter><NotificationInbox scope="admin" sessionKey="/admin:1" /></MemoryRouter>);
    await act(async () => { await Promise.resolve(); });

    await act(async () => { await vi.advanceTimersByTimeAsync(119 * 60_000); });
    expect(getUnreadNotificationCount).toHaveBeenCalledTimes(120);

    await act(async () => { await vi.advanceTimersByTimeAsync(2 * 60_000); });
    expect(getUnreadNotificationCount).toHaveBeenCalledTimes(120);
    expect(sessionStorage.getItem("adminToken")).toBeNull();
    expect(expiredScopes).toEqual(["admin"]);

    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(5 * 60_000);
    });
    expect(getUnreadNotificationCount).toHaveBeenCalledTimes(120);
  });

  it("resets the 2-hour idle window whenever the user interacts with the page", async () => {
    render(<MemoryRouter><NotificationInbox scope="admin" sessionKey="/admin:1" /></MemoryRouter>);
    await act(async () => { await Promise.resolve(); });

    await act(async () => { await vi.advanceTimersByTimeAsync(100 * 60_000); });
    expect(getUnreadNotificationCount).toHaveBeenCalledTimes(101);

    act(() => { window.dispatchEvent(new Event("pointerdown")); });
    await act(async () => { await vi.advanceTimersByTimeAsync(60 * 60_000); });
    expect(getUnreadNotificationCount).toHaveBeenCalledTimes(161);
    expect(sessionStorage.getItem("adminToken")).toBe("admin-token-1");
    expect(expiredScopes).toEqual([]);

    await act(async () => { await vi.advanceTimersByTimeAsync(60 * 60_000); });
    expect(getUnreadNotificationCount).toHaveBeenCalledTimes(220);
    expect(sessionStorage.getItem("adminToken")).toBeNull();
    expect(expiredScopes).toEqual(["admin"]);
  });
});
