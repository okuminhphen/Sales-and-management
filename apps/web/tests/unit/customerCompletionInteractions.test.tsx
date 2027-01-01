import { MemoryRouter } from "react-router-dom";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ read: vi.fn(), mark: vi.fn() }));
vi.mock("../../src/services/notificationService", () => ({ getMyNotifications: api.read, markNotificationRead: api.mark, getUnreadNotificationCount: vi.fn().mockResolvedValue(0) }));
import NotificationInbox from "../../src/components/NotificationInbox/NotificationInbox";

const date = "2026-10-22T00:00:00.000Z";
const row = (readAt: string | null = null) => ({ id: "20", title: "Đơn hàng đã cập nhật", type: "order_updated", content: "Đơn hàng của bạn", createdAt: date, readAt });
const page = (readAt: string | null = null) => ({ data: { EC: 0, DT: [row(readAt)], pagination: { nextCursor: null } } });
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(yes => { resolve = yes; }); return { promise, resolve }; }
const open = () => fireEvent.click(screen.getByRole("button", { name: /^Thông báo$/ }));

describe("customer notification completion", () => {
  beforeEach(() => { vi.clearAllMocks(); api.read.mockResolvedValue(page()); api.mark.mockResolvedValue({ data: { EC: 0 } }); });

  it("keeps a confirmed mark-read when an earlier refresh returns an unread snapshot", async () => {
    const refresh = deferred<ReturnType<typeof page>>();
    api.read.mockResolvedValueOnce(page()).mockReturnValueOnce(refresh.promise);
    render(<MemoryRouter><NotificationInbox scope="customer" /></MemoryRouter>); open();
    await screen.findByText("Đơn hàng đã cập nhật");
    fireEvent.keyDown(document, { key: "Escape" }); open();
    await waitFor(() => expect(api.read).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole("button", { name: "Đánh dấu đã đọc" }));
    await screen.findByText("Đã đọc");
    await act(async () => { refresh.resolve(page()); });
    expect(screen.getByText("Đã đọc")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Đánh dấu đã đọc" })).not.toBeInTheDocument();
  });

  it("retries a failed mark on an older page without losing already loaded notifications", async () => {
    api.read.mockResolvedValueOnce({ data: { EC: 0, DT: [row()], pagination: { nextCursor: { beforeCreatedAt: date, beforeId: "20" } } } })
      .mockResolvedValue({ data: { EC: 0, DT: [{ ...row(), id: "19", title: "Thông báo cũ" }], pagination: { nextCursor: null } } });
    api.mark.mockRejectedValueOnce(new Error("Lost acknowledgement"));
    render(<MemoryRouter><NotificationInbox scope="customer" /></MemoryRouter>); open();
    fireEvent.click(await screen.findByRole("button", { name: "Tải thông báo cũ hơn" }));
    await screen.findByText("Thông báo cũ");
    fireEvent.click(screen.getAllByRole("button", { name: "Đánh dấu đã đọc" })[1]);
    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    await screen.findByText("Đã đọc");
    expect(api.mark).toHaveBeenLastCalledWith("customer", "19");
    expect(api.mark).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Đơn hàng đã cập nhật")).toBeInTheDocument();
    expect(screen.getByText("Thông báo cũ")).toBeInTheDocument();
  });
});
