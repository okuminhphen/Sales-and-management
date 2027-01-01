import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, type AxiosResponse } from "axios";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import AdminLeftNavbar from "../../../src/components/AdminLeftNavbar/AdminLeftNavbar";
import ShopInboxPage from "../../../src/pages/ShopInboxPage/ShopInboxPage";
import { ShopProvider } from "../../../src/providers/ShopProvider";
import {
  getShopConversationMessages,
  listShopConversations,
  markShopConversationHandled,
  sendShopReply,
  type InboxConversation,
  type InboxMessage,
} from "../../../src/services/shopInboxService";

vi.mock("../../../src/services/shopInboxService", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../src/services/shopInboxService")>();
  return {
    ...actual,
    listShopConversations: vi.fn(),
    getShopConversationMessages: vi.fn(),
    sendShopReply: vi.fn(),
    markShopConversationHandled: vi.fn(),
  };
});

const LocationProbe = () => <output aria-label="address">{useLocation().search}</output>;
const apiErr = (status: number, code: string) =>
  new AxiosError(code, String(status), undefined, undefined, { status, data: { error: { code } } } as AxiosResponse);

const makeConv = (overrides: Partial<InboxConversation> = {}): InboxConversation => ({
  id: "10",
  customer: { id: "20", name: "Nguyễn Lan" },
  lastMessage: { seq: "5", senderType: "customer", preview: "Còn áo size M không?", createdAt: "2026-12-25T08:00:00.000Z" },
  needsReply: true,
  ...overrides,
});

const makeMsg = (overrides: Partial<InboxMessage> = {}): InboxMessage => ({
  id: "100", seq: "5", senderType: "customer", senderName: null,
  content: "Còn áo size M không?", createdAt: "2026-12-25T08:00:00.000Z", ...overrides,
});

const renderInbox = (at = "/admin?tab=messages", onCountSync = vi.fn()) => render(
  <MemoryRouter initialEntries={[at]}>
    <ShopInboxPage onCountSync={onCountSync} />
    <LocationProbe />
  </MemoryRouter>,
);

describe("ShopInboxPage replies, IME, retries, concurrent customer messages, handled, and mobile nav", () => {
  beforeEach(() => { vi.resetAllMocks(); });

  it("sends with seenSeq on Enter (not Shift+Enter or IME), keeps focus via readOnly, and reloads open thread", async () => {
    const conv = makeConv();
    const reply = makeMsg({ id: "101", seq: "6", senderType: "staff", senderName: "Minh", content: "Còn đủ size M ạ" });
    const onCountSync = vi.fn();
    let resolveSend!: (value: InboxMessage) => void;

    vi.mocked(listShopConversations).mockResolvedValue({ conversations: [conv], nextCursor: null });
    vi.mocked(getShopConversationMessages)
      .mockResolvedValueOnce({ conversation: conv, messages: [makeMsg()], nextBeforeSeq: null })
      .mockResolvedValueOnce({ conversation: { ...conv, needsReply: false }, messages: [makeMsg(), reply], nextBeforeSeq: null });
    vi.mocked(sendShopReply).mockImplementationOnce(() => new Promise((resolve) => { resolveSend = resolve; }));

    renderInbox("/admin?tab=messages", onCountSync);
    fireEvent.click(await screen.findByRole("button", { name: /Nguyễn Lan/ }));
    expect(await screen.findByText("Khách hàng")).toBeVisible();

    const input = screen.getByRole("textbox", { name: "Nhập tin nhắn trả lời" });
    input.focus();
    fireEvent.change(input, { target: { value: "Còn đủ size M ạ" } });

    fireEvent.keyDown(input, { key: "Enter", isComposing: true });
    fireEvent.keyDown(input, { key: "Enter", shiftKey: true });
    expect(sendShopReply).not.toHaveBeenCalled();

    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(sendShopReply).toHaveBeenCalledWith("10", expect.objectContaining({
      content: "Còn đủ size M ạ", seenSeq: "5",
    })));
    expect(input).toHaveAttribute("readonly");
    expect(input).not.toBeDisabled();
    expect(input).toHaveFocus();

    resolveSend(reply);
    await waitFor(() => expect(getShopConversationMessages).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("Cửa hàng · Minh")).toBeVisible();
    expect(input).toHaveValue("");
    expect(onCountSync).toHaveBeenCalled();
  });

  it("keeps text on send failure, shows CONVERSATION_NOT_SENDABLE, and retries with the exact same clientMessageId", async () => {
    const conv = makeConv();
    vi.mocked(listShopConversations).mockResolvedValue({ conversations: [conv], nextCursor: null });
    vi.mocked(getShopConversationMessages).mockResolvedValue({ conversation: conv, messages: [makeMsg()], nextBeforeSeq: null });
    vi.mocked(sendShopReply)
      .mockRejectedValueOnce(apiErr(409, "CONVERSATION_NOT_SENDABLE"))
      .mockResolvedValueOnce(makeMsg({ id: "102", seq: "6", senderType: "staff", content: "Thử gửi lại" }));

    renderInbox("/admin?tab=messages&conversation=10");
    await screen.findByText("Còn áo size M không?", { selector: ".hs-shop-inbox__msg-body" });

    const input = screen.getByRole("textbox", { name: "Nhập tin nhắn trả lời" });
    fireEvent.change(input, { target: { value: "Thử gửi lại" } });
    fireEvent.click(screen.getByRole("button", { name: "Gửi" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Khách này hiện không nhận được tin nhắn.");
    expect(input).toHaveValue("Thử gửi lại");

    fireEvent.click(screen.getByRole("button", { name: "Gửi lại" }));
    await waitFor(() => expect(sendShopReply).toHaveBeenCalledTimes(2));
    const firstKey = vi.mocked(sendShopReply).mock.calls[0][1].clientMessageId;
    const secondKey = vi.mocked(sendShopReply).mock.calls[1][1].clientMessageId;
    expect(secondKey).toBe(firstKey);
  });

  it("keeps needsReply true and keeps conversation in list when customer sends a message during reply (seq > seenSeq + 1)", async () => {
    const conv = makeConv();
    const customerNew = makeMsg({ id: "106", seq: "6", senderType: "customer", content: "Cho mình màu đen nhé" });
    const staffReply = makeMsg({ id: "107", seq: "7", senderType: "staff", content: "Dạ còn ạ" });

    vi.mocked(listShopConversations).mockResolvedValue({ conversations: [conv], nextCursor: null });
    vi.mocked(getShopConversationMessages)
      .mockResolvedValueOnce({ conversation: conv, messages: [makeMsg()], nextBeforeSeq: null })
      .mockResolvedValueOnce({ conversation: { ...conv, needsReply: true }, messages: [makeMsg(), customerNew, staffReply], nextBeforeSeq: null });
    vi.mocked(sendShopReply).mockResolvedValueOnce(staffReply);

    renderInbox("/admin?tab=messages&conversation=10");
    await screen.findByText("Còn áo size M không?", { selector: ".hs-shop-inbox__msg-body" });

    const input = screen.getByRole("textbox", { name: "Nhập tin nhắn trả lời" });
    fireEvent.change(input, { target: { value: "Dạ còn ạ" } });
    fireEvent.click(screen.getByRole("button", { name: "Gửi" }));

    expect(await screen.findByText("Cho mình màu đen nhé")).toBeVisible();
    const listPane = screen.getByRole("region", { name: "Danh sách hội thoại" });
    expect(within(listPane).getByText("Nguyễn Lan")).toBeVisible();
    expect(screen.getByRole("button", { name: "Đã xử lý" })).toBeVisible();
  });

  it("reads the list again when a retry was already stored before the customer's newest message", async () => {
    const conv = makeConv({ lastMessage: { seq: "7", senderType: "customer", preview: "Có màu đen không?", createdAt: "2026-12-25T08:02:00.000Z" } });
    const stored = makeMsg({ id: "106", seq: "6", senderType: "staff", content: "Dạ còn ạ" });
    const newest = makeMsg({ id: "107", seq: "7", content: "Có màu đen không?" });
    vi.mocked(listShopConversations).mockResolvedValue({ conversations: [conv], nextCursor: null });
    vi.mocked(getShopConversationMessages).mockResolvedValue({ conversation: conv, messages: [makeMsg(), stored, newest], nextBeforeSeq: null });
    vi.mocked(sendShopReply).mockResolvedValueOnce(stored);

    renderInbox("/admin?tab=messages&conversation=10");
    const input = await screen.findByRole("textbox", { name: "Nhập tin nhắn trả lời" });
    await waitFor(() => expect(input).toBeEnabled());
    fireEvent.change(input, { target: { value: "Dạ còn ạ" } });
    fireEvent.click(screen.getByRole("button", { name: "Gửi" }));

    await waitFor(() => expect(listShopConversations).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(input).toHaveValue(""));
    const listPane = screen.getByRole("region", { name: "Danh sách hội thoại" });
    expect(within(listPane).getByText("Có màu đen không?")).toBeVisible();
    expect(screen.getByRole("button", { name: "Đã xử lý" })).toBeVisible();
  });

  it("moves focus with the conversation when it opens, is handled and closes", async () => {
    const conv = makeConv();
    vi.mocked(listShopConversations).mockResolvedValue({ conversations: [conv], nextCursor: null });
    vi.mocked(getShopConversationMessages).mockResolvedValue({ conversation: conv, messages: [makeMsg()], nextBeforeSeq: null });
    vi.mocked(markShopConversationHandled).mockResolvedValueOnce({ ...conv, needsReply: false });
    renderInbox();
    fireEvent.click(await screen.findByRole("button", { name: /Nguyễn Lan/ }));
    const title = await screen.findByRole("heading", { name: "Nguyễn Lan" });
    expect(title).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Quay lại danh sách hội thoại" }));
    expect(screen.getByRole("button", { name: /Nguyễn Lan/ })).toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: /Nguyễn Lan/ }));
    const handled = screen.getByRole("button", { name: "Đã xử lý" });
    await waitFor(() => expect(handled).toBeEnabled());
    handled.focus();
    fireEvent.click(handled);
    await waitFor(() => expect(screen.queryByRole("button", { name: "Đã xử lý" })).toBeNull());
    expect(screen.getByRole("heading", { name: "Nguyễn Lan" })).toHaveFocus();
    // Its row is gone from the list of conversations that need a reply.
    fireEvent.click(screen.getByRole("button", { name: "Quay lại danh sách hội thoại" }));
    expect(screen.getByRole("button", { name: "Cần trả lời" })).toHaveFocus();
  });

  it("keeps what is on screen when older messages or more conversations cannot be read", async () => {
    const conv = makeConv();
    vi.mocked(listShopConversations)
      .mockResolvedValueOnce({ conversations: [conv], nextCursor: "next" })
      .mockRejectedValueOnce(apiErr(500, "INTERNAL_ERROR"));
    vi.mocked(getShopConversationMessages)
      .mockResolvedValueOnce({ conversation: conv, messages: [makeMsg()], nextBeforeSeq: "5" })
      .mockRejectedValueOnce(apiErr(500, "INTERNAL_ERROR"));
    renderInbox("/admin?tab=messages&conversation=10");
    fireEvent.click(await screen.findByRole("button", { name: "Tải tin cũ hơn" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Dịch vụ tạm thời không khả dụng");
    expect(screen.getByText("Khách hàng")).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Nhập tin nhắn trả lời" })).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "Tải thêm" }));
    await waitFor(() => expect(screen.getAllByRole("alert")).toHaveLength(2));
    expect(screen.getByText("Nguyễn Lan", { selector: "strong" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Tải thêm" })).toBeEnabled();
  });

  it("marks handled, updates mobile open-thread state with Back button, renders plain text safely, and shows sidebar badge", async () => {
    const conv = makeConv();
    const onCountSync = vi.fn();
    vi.mocked(listShopConversations).mockResolvedValue({ conversations: [conv], nextCursor: null });
    vi.mocked(getShopConversationMessages).mockResolvedValue({
      conversation: conv,
      messages: [makeMsg({ content: "<script>alert(1)</script>\nDòng 2" })],
      nextBeforeSeq: null,
    });
    vi.mocked(markShopConversationHandled).mockResolvedValueOnce({ ...conv, needsReply: false });

    const { container, unmount } = renderInbox("/admin?tab=messages", onCountSync);
    fireEvent.click(await screen.findByRole("button", { name: /Nguyễn Lan/ }));
    expect(await screen.findByText(/<script>alert\(1\)<\/script>/)).toBeVisible();
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector(".hs-shop-inbox__shell")).toHaveClass("is-thread-open");
    expect(screen.getByLabelText("address")).toHaveTextContent("?tab=messages&conversation=10");

    fireEvent.click(screen.getByRole("button", { name: "Đã xử lý" }));
    await waitFor(() => expect(markShopConversationHandled).toHaveBeenCalledWith("10", "5"));
    expect(onCountSync).toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Quay lại danh sách hội thoại" }));
    expect(screen.getByLabelText("address")).toHaveTextContent("?tab=messages");
    expect(container.querySelector(".hs-shop-inbox__shell")).not.toHaveClass("is-thread-open");
    unmount();

    const nav = render(
      <ShopProvider>
        <AdminLeftNavbar activeTab="dashboard" badges={{ messages: 3 }} isMobileOpen={false} isSidebarCollapsed={false}
          onCloseMobile={vi.fn()} onSelect={vi.fn()} role="STORE_OWNER" selectedBranchId={null} />
      </ShopProvider>,
    );
    expect(screen.getByRole("button", { name: "Tin nhắn, 3 cần trả lời" })).toHaveTextContent("3");
    nav.rerender(
      <ShopProvider>
        <AdminLeftNavbar activeTab="dashboard" badges={{ messages: 120 }} isMobileOpen={false} isSidebarCollapsed={false}
          onCloseMobile={vi.fn()} onSelect={vi.fn()} role="BRANCH_MANAGER" selectedBranchId={null} />
      </ShopProvider>,
    );
    expect(screen.queryByRole("button", { name: /Tin nhắn/ })).not.toBeInTheDocument();
  });
});
