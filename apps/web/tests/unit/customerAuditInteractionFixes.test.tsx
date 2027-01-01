import { MemoryRouter } from "react-router-dom";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ read: vi.fn(), mark: vi.fn(), bot: vi.fn() }));
vi.mock("../../src/services/notificationService", () => ({ getMyNotifications: api.read, markNotificationRead: api.mark, getUnreadNotificationCount: vi.fn().mockResolvedValue(0) }));
vi.mock("../../src/services/chatBotService", () => ({ sendMessage: api.bot }));
vi.mock("../../src/routes/AppRoutes", () => ({ default: () => <main>Storefront</main> }));
vi.mock("../../src/components/ChatRealTime/ChatRealTime", () => ({ default: () => null }));
vi.mock("../../src/providers/RouteScopedRecaptchaProvider", () => ({ RouteScopedRecaptchaProvider: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("../../src/store/slices/cartSlice", () => ({ loadLocalStorageCart: () => ({ type: "cart/local" }), fetchCart: () => ({ type: "cart/fetch" }) }));
vi.mock("../../src/store/slices/adminSlice", () => ({ logoutAdmin: () => ({ type: "admin/logout" }) }));

import NotificationInbox from "../../src/components/NotificationInbox/NotificationInbox";
import App from "../../src/App";
import userReducer, { logout, setUser, updateUserThunk } from "../../src/store/slices/userSlice";
import type { UserSession } from "../../src/types/auth";

function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(yes => { resolve = yes; }); return { promise, resolve }; }
const page = () => ({ data: { EC: 0, DT: [{ id: "20", title: "Đơn hàng cập nhật", type: "order_updated", content: "Đơn của bạn", createdAt: "2026-10-22T00:00:00.000Z", readAt: null }], pagination: { nextCursor: null } } });

describe("customer interaction session and acknowledgement regressions", () => {
  beforeEach(() => { vi.clearAllMocks(); window.history.replaceState({}, "", "/products"); });

  it("retains a successful read acknowledgement when the customer closes and reopens the inbox during PATCH", async () => {
    const marking = deferred<{ data: { EC: number } }>();
    const staleRefresh = deferred<ReturnType<typeof page>>();
    api.read.mockResolvedValueOnce(page()).mockReturnValueOnce(staleRefresh.promise);
    api.mark.mockReturnValueOnce(marking.promise);
    render(<MemoryRouter><NotificationInbox scope="customer" /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: /^Thông báo$/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Đánh dấu đã đọc" }));
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: /^Thông báo$/ }));
    await waitFor(() => expect(api.read).toHaveBeenCalledTimes(2));
    await act(async () => { marking.resolve({ data: { EC: 0 } }); });
    await act(async () => { staleRefresh.resolve(page()); });
    expect(screen.queryByRole("button", { name: "Đánh dấu đã đọc" })).not.toBeInTheDocument();
    expect(screen.getByText("Đã đọc")).toBeInTheDocument();
  });

  it("removes customer chatbot messages when their session expires on a public page", async () => {
    api.bot.mockResolvedValue({ data: { reply: "Gợi ý riêng cho yêu cầu của bạn", products: [] } });
    const initial = { user: { currentUser: { userId: "7" } as { userId: string } | null }, admin: { adminInfo: null } };
    const store = configureStore({ reducer: (state = initial, action) => action.type === "user/logout" ? { ...state, user: { currentUser: null } } : state });
    render(<Provider store={store}><App /></Provider>);
    fireEvent.click(screen.getByRole("button", { name: "Mở trợ lý sản phẩm" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Tôi cần đồ cho tình trạng cá nhân của tôi" } });
    fireEvent.click(screen.getByRole("button", { name: "Gửi" }));
    await screen.findByText("Gợi ý riêng cho yêu cầu của bạn");
    act(() => { window.dispatchEvent(new CustomEvent("sales:session-expired", { detail: { scope: "customer" } })); });
    expect(store.getState().user.currentUser).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Mở trợ lý sản phẩm" }));
    expect(screen.queryByText("Tôi cần đồ cho tình trạng cá nhân của tôi")).not.toBeInTheDocument();
    expect(screen.queryByText("Gợi ý riêng cho yêu cầu của bạn")).not.toBeInTheDocument();
  });

  it("does not apply an old successful mark after switching scopes and returning", async () => {
    const marking = deferred<{ data: { EC: number } }>();
    api.read.mockResolvedValue(page()); api.mark.mockReturnValueOnce(marking.promise);
    const view = render(<MemoryRouter><NotificationInbox scope="customer" /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: /^Thông báo$/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Đánh dấu đã đọc" }));
    view.rerender(<MemoryRouter><NotificationInbox scope="admin" /></MemoryRouter>);
    await waitFor(() => expect(api.read).toHaveBeenCalledTimes(2));
    view.rerender(<MemoryRouter><NotificationInbox scope="customer" /></MemoryRouter>);
    await waitFor(() => expect(api.read).toHaveBeenCalledTimes(3));
    await act(async () => { marking.resolve({ data: { EC: 0 } }); });
    expect(screen.getByRole("button", { name: "Đánh dấu đã đọc" })).toBeEnabled();
    expect(screen.queryByText("Đã đọc")).not.toBeInTheDocument();
  });

  it.each(["another-account", "same-account-new-session"])("discards a pending chatbot reply across %s", async boundary => {
    const reply = deferred<{ data: { reply: string; products: [] } }>();
    api.bot.mockReturnValueOnce(reply.promise).mockResolvedValue({ data: { reply: "Phản hồi phiên mới", products: [] } });
    const initial = { user: { currentUser: { userId: "7", token: "session-one" } }, admin: { adminInfo: null } };
    const store = configureStore({ reducer: (state = initial, action) => action.type === "session/replace"
      ? { ...state, user: { currentUser: { userId: boundary === "another-account" ? "8" : "7", token: "session-two" } } } : state });
    render(<Provider store={store}><App /></Provider>);
    fireEvent.click(screen.getByRole("button", { name: "Mở trợ lý sản phẩm" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Nội dung riêng phiên cũ" } });
    fireEvent.click(screen.getByRole("button", { name: "Gửi" }));
    act(() => { store.dispatch({ type: "session/replace" }); });
    fireEvent.click(screen.getByRole("button", { name: "Mở trợ lý sản phẩm" }));
    expect(screen.getByRole("textbox")).toHaveValue("");
    expect(screen.getByRole("textbox")).toBeEnabled();
    await act(async () => { reply.resolve({ data: { reply: "Phản hồi riêng phiên cũ", products: [] } }); });
    expect(screen.queryByText("Nội dung riêng phiên cũ")).not.toBeInTheDocument();
    expect(screen.queryByText("Phản hồi riêng phiên cũ")).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Câu hỏi mới" } });
    fireEvent.click(screen.getByRole("button", { name: "Gửi" }));
    await screen.findByText("Phản hồi phiên mới");
  });

  it("clears chatbot state after a batched logout and same-account login even if token text is unchanged", async () => {
    const reply = deferred<{ data: { reply: string; products: [] } }>();
    api.bot.mockReturnValueOnce(reply.promise);
    const store = configureStore({ reducer: { user: userReducer, admin: () => ({ adminInfo: null }) } });
    const session = { userId: "7", customerId: "7", accountId: "9", token: "unchanged-token", email: "customer@example.com", userRole: { name: "CUSTOMER" } } as UserSession;
    store.dispatch(setUser(session));
    render(<Provider store={store}><App /></Provider>);
    fireEvent.click(screen.getByRole("button", { name: "Mở trợ lý sản phẩm" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Nội dung phiên trước" } });
    fireEvent.click(screen.getByRole("button", { name: "Gửi" }));
    act(() => { store.dispatch(logout()); store.dispatch(setUser(session)); });
    expect(screen.getByRole("textbox")).toHaveValue("");
    expect(screen.queryByText("Nội dung phiên trước")).not.toBeInTheDocument();
    await act(async () => { reply.resolve({ data: { reply: "Phản hồi phiên trước", products: [] } }); });
    expect(screen.queryByText("Phản hồi phiên trước")).not.toBeInTheDocument();
  });

  it("keeps the current chatbot conversation through an ordinary profile update", async () => {
    const reply = deferred<{ data: { reply: string; products: [] } }>();
    api.bot.mockReturnValueOnce(reply.promise);
    const store = configureStore({ reducer: { user: userReducer, admin: () => ({ adminInfo: null }) } });
    const session = { userId: "7", customerId: "7", accountId: "9", token: "session-token", email: "customer@example.com", userRole: { name: "CUSTOMER" } } as UserSession;
    store.dispatch(setUser(session));
    render(<Provider store={store}><App /></Provider>);
    fireEvent.click(screen.getByRole("button", { name: "Mở trợ lý sản phẩm" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Nội dung đang trao đổi" } });
    fireEvent.click(screen.getByRole("button", { name: "Gửi" }));
    const command = { userId: session.userId, updatedData: { fullname: "Tên mới" } };
    act(() => {
      store.dispatch(updateUserThunk.pending("profile", command));
      store.dispatch(updateUserThunk.fulfilled({ id: session.userId, accountId: session.accountId, username: null, fullname: "Tên mới", email: session.email, phone: null }, "profile", command));
    });
    await act(async () => { reply.resolve({ data: { reply: "Phản hồi hiện tại", products: [] } }); });
    expect(screen.getByText("Nội dung đang trao đổi")).toBeInTheDocument();
    expect(screen.getByText("Phản hồi hiện tại")).toBeInTheDocument();
  });
});
