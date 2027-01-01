import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ read: vi.fn(), mark: vi.fn(), count: vi.fn() }));
vi.mock("../../src/services/notificationService", () => ({
  getMyNotifications: api.read,
  getUnreadNotificationCount: api.count,
  markNotificationRead: api.mark,
}));
import NotificationInbox from "../../src/components/NotificationInbox/NotificationInbox";

const date = "2026-10-19T00:00:00.000Z";
const row = (id: string, title = `Notification ${id}`, readAt: string | null = null) => ({ id, title, type: "order_updated", content: `Content ${id}`, createdAt: date, readAt, order: null });
const cursor = { beforeCreatedAt: date, beforeId: "20" };
const page = (items: ReturnType<typeof row>[], nextCursor: typeof cursor | null = null) => ({ data: { EC: 0, DT: items, pagination: { nextCursor } } });
function deferred<T>() { let resolve!: (value: T) => void; let reject!: (error: Error) => void; const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }
const open = () => fireEvent.click(screen.getByRole("button", { name: /^Thông báo$/ }));
const wrap = (scope: "customer" | "admin") => <MemoryRouter><NotificationInbox scope={scope} /></MemoryRouter>;

describe("notification inbox recovery and context ownership", () => {
  beforeEach(() => { vi.clearAllMocks(); api.read.mockResolvedValue(page([])); api.mark.mockResolvedValue({ data: { EC: 0 } }); api.count.mockResolvedValue(0); });

  it("retries a failed older page without losing the first page or duplicating boundary rows", async () => {
    api.read.mockResolvedValueOnce(page([row("21"), row("20")], cursor))
      .mockRejectedValueOnce(new Error("Network unavailable"))
      .mockResolvedValueOnce(page([row("20"), row("19")]));
    render(wrap("customer")); open();
    await screen.findByText("Notification 21");
    fireEvent.click(screen.getByRole("button", { name: "Tải thông báo cũ hơn" }));
    await screen.findByRole("alert");
    expect(screen.getByText("Notification 21")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    await screen.findByText("Notification 19");
    expect(screen.getAllByText("Notification 20")).toHaveLength(1);
    expect(screen.getByText("Notification 21")).toBeInTheDocument();
    expect(api.read.mock.calls[2]).toEqual(["customer", cursor]);
  });

  it("reopens an unpaginated inbox from the server and discovers a newly inserted notification", async () => {
    api.read.mockResolvedValueOnce(page([row("20")])).mockResolvedValueOnce(page([row("21"), row("20")]));
    render(wrap("customer")); open();
    await screen.findByText("Notification 20");
    fireEvent.keyDown(document, { key: "Escape" }); open();
    await screen.findByText("Notification 21");
    expect(api.read).toHaveBeenLastCalledWith("customer", undefined);
  });

  it("hides the previous scope's private rows immediately while the new scope is loading", async () => {
    const next = deferred<ReturnType<typeof page>>();
    api.read.mockResolvedValueOnce(page([row("20", "Private customer order")])).mockReturnValueOnce(next.promise);
    const view = render(wrap("customer")); open();
    await screen.findByText("Private customer order");
    view.rerender(wrap("admin"));
    expect(screen.queryByText("Private customer order")).not.toBeInTheDocument();
    await act(async () => { next.resolve(page([row("30", "Admin assignment")])); });
    expect(screen.getByText("Admin assignment")).toBeInTheDocument();
  });

  it("allows only one mark-read mutation for two clicks before React renders the pending state", async () => {
    api.read.mockResolvedValueOnce(page([row("20")]));
    const pending = deferred<unknown>(); api.mark.mockReturnValue(pending.promise);
    render(wrap("customer")); open();
    await screen.findByText("Notification 20");
    const button = screen.getByRole("button", { name: "Đánh dấu đã đọc" });
    act(() => { button.click(); button.click(); });
    expect(api.mark).toHaveBeenCalledTimes(1);
    await act(async () => { pending.resolve({ data: { EC: 0 } }); });
    expect(screen.getByText("Đã đọc")).toBeInTheDocument();
  });

  it("does not surface a previous scope's late mark-read failure in the next scope", async () => {
    api.read.mockResolvedValueOnce(page([row("20")])).mockResolvedValueOnce(page([row("30", "Admin assignment")]));
    const pending = deferred<unknown>(); api.mark.mockReturnValueOnce(pending.promise);
    const view = render(wrap("customer")); open();
    await screen.findByText("Notification 20");
    fireEvent.click(screen.getByRole("button", { name: "Đánh dấu đã đọc" }));
    view.rerender(wrap("admin"));
    await screen.findByText("Admin assignment");
    await act(async () => { pending.reject(new Error("Old request timed out")); });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Đánh dấu đã đọc" })).toBeEnabled();
  });

  it("reconciles a lost mark acknowledgement by reading the committed server state on reopen", async () => {
    api.read.mockResolvedValueOnce(page([row("20")])).mockResolvedValueOnce(page([row("20", "Notification 20", date)]));
    api.mark.mockRejectedValueOnce(new Error("Acknowledgement lost"));
    render(wrap("customer")); open();
    await screen.findByText("Notification 20");
    fireEvent.click(screen.getByRole("button", { name: "Đánh dấu đã đọc" }));
    await screen.findByRole("alert");
    expect(screen.queryByText("Đã đọc")).not.toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" }); open();
    await screen.findByText("Đã đọc");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("ignores a mark-read failure from an earlier opening after the inbox has reopened", async () => {
    api.read.mockResolvedValueOnce(page([row("20")])).mockResolvedValueOnce(page([row("20", "Notification 20", date)]));
    const pending = deferred<unknown>(); api.mark.mockReturnValueOnce(pending.promise);
    render(wrap("customer")); open();
    await screen.findByText("Notification 20");
    fireEvent.click(screen.getByRole("button", { name: "Đánh dấu đã đọc" }));
    fireEvent.keyDown(document, { key: "Escape" }); open();
    await screen.findByText("Đã đọc");
    await act(async () => { pending.reject(new Error("Stale timeout")); });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
