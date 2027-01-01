import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import ShopInboxPage from "../../../src/pages/ShopInboxPage/ShopInboxPage";
import {
  getShopConversationMessages,
  listShopConversations,
  type InboxConversation,
  type InboxMessage,
} from "../../../src/services/shopInboxService";
import { resetUserActivity } from "../../../src/utils/userActivity";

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

const conv = (id: string, name: string): InboxConversation => ({
  id,
  customer: { id: `${id}0`, name },
  lastMessage: { seq: "2", senderType: "customer", preview: `Xin chào từ ${name}`, createdAt: "2026-12-25T08:00:00.000Z" },
  needsReply: true,
});

const msg = (id: string, seq: string, content: string): InboxMessage => ({
  id, seq, senderType: "customer", senderName: null, content, createdAt: "2026-12-25T08:00:00.000Z",
});

describe("ShopInboxPage refreshes, draft isolation, race guards, and sequence gaps", () => {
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

  it("preserves loaded pages on 30s list refresh and keeps drafts across switches and 10s thread refresh", async () => {
    vi.useFakeTimers();
    const first20 = Array.from({ length: 20 }, (_, i) => conv(String(i + 1), `Khách ${i + 1}`));
    const extra5 = Array.from({ length: 5 }, (_, i) => conv(String(i + 21), `Khách ${i + 21}`));

    vi.mocked(listShopConversations)
      .mockResolvedValueOnce({ conversations: first20, nextCursor: "cursor-20" })
      .mockResolvedValueOnce({ conversations: extra5, nextCursor: null })
      .mockResolvedValue({ conversations: [...first20, ...extra5], nextCursor: null });
    vi.mocked(getShopConversationMessages).mockImplementation(async (id) => ({
      conversation: first20.find((c) => c.id === id) ?? first20[0],
      messages: [msg(`${id}1`, "1", `Tin mở đầu ${id}`)],
      nextBeforeSeq: null,
    }));

    render(<MemoryRouter initialEntries={["/admin?tab=messages"]}><ShopInboxPage /></MemoryRouter>);
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });

    fireEvent.click(screen.getByRole("button", { name: "Tải thêm" }));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(screen.getByText("Khách 25")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Khách 1\b/ }));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    const input = screen.getByRole("textbox", { name: "Nhập tin nhắn trả lời" });
    fireEvent.change(input, { target: { value: "Bản nháp khách 1" } });

    fireEvent.click(screen.getByRole("button", { name: /Khách 2\b/ }));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(screen.getByRole("textbox", { name: "Nhập tin nhắn trả lời" })).toHaveValue("");

    fireEvent.click(screen.getByRole("button", { name: /Khách 1\b/ }));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(screen.getByRole("textbox", { name: "Nhập tin nhắn trả lời" })).toHaveValue("Bản nháp khách 1");

    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
    expect(listShopConversations).toHaveBeenLastCalledWith(expect.objectContaining({ limit: 25 }), expect.anything());
    expect(screen.getByRole("textbox", { name: "Nhập tin nhắn trả lời" })).toHaveValue("Bản nháp khách 1");
  });

  it("ignores a late thread response after switching to another conversation", async () => {
    const convA = conv("10", "Khách A");
    const convB = conv("20", "Khách B");
    let resolveA!: (value: Awaited<ReturnType<typeof getShopConversationMessages>>) => void;

    vi.mocked(listShopConversations).mockResolvedValue({ conversations: [convA, convB], nextCursor: null });
    vi.mocked(getShopConversationMessages)
      .mockImplementationOnce(() => new Promise((resolve) => { resolveA = resolve; }))
      .mockResolvedValueOnce({ conversation: convB, messages: [msg("201", "1", "Tin của khách B")], nextBeforeSeq: null });

    render(<MemoryRouter initialEntries={["/admin?tab=messages"]}><ShopInboxPage /></MemoryRouter>);
    fireEvent.click(await screen.findByRole("button", { name: /Khách A/ }));
    fireEvent.click(screen.getByRole("button", { name: /Khách B/ }));

    expect(await screen.findByText("Tin của khách B")).toBeVisible();
    await act(async () => {
      resolveA({ conversation: convA, messages: [msg("101", "1", "Tin cũ khách A")], nextBeforeSeq: null });
      await Promise.resolve();
    });
    expect(screen.getByText("Tin của khách B")).toBeVisible();
    expect(screen.queryByText("Tin cũ khách A")).not.toBeInTheDocument();
  });

  it("replaces messages on sequence gap during 10s refresh and shows Tin mới instead of jumping scroll", async () => {
    vi.useFakeTimers();
    const c = conv("10", "Khách C");
    vi.mocked(listShopConversations).mockResolvedValue({ conversations: [c], nextCursor: null });
    vi.mocked(getShopConversationMessages)
      .mockResolvedValueOnce({ conversation: c, messages: [msg("1", "1", "Tin 1"), msg("2", "2", "Tin 2")], nextBeforeSeq: null })
      .mockResolvedValueOnce({ conversation: c, messages: [msg("10", "10", "Tin 10"), msg("11", "11", "Tin 11")], nextBeforeSeq: "10" })
      .mockResolvedValueOnce({ conversation: c, messages: [msg("8", "8", "Tin 8")], nextBeforeSeq: null });

    const { container } = render(
      <MemoryRouter initialEntries={["/admin?tab=messages&conversation=10"]}><ShopInboxPage /></MemoryRouter>,
    );
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(screen.getByText("Tin 1")).toBeInTheDocument();

    const scroller = container.querySelector<HTMLDivElement>(".hs-shop-inbox__messages")!;
    Object.defineProperty(scroller, "scrollHeight", { configurable: true, value: 1000 });
    Object.defineProperty(scroller, "clientHeight", { configurable: true, value: 200 });
    scroller.scrollTop = 0;
    fireEvent.scroll(scroller);

    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
    expect(screen.queryByText("Tin 1")).not.toBeInTheDocument();
    expect(screen.getByText("Tin 10")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tin mới" })).toBeInTheDocument();
    expect(scroller.scrollTop).toBe(0);

    fireEvent.click(screen.getByRole("button", { name: "Tải tin cũ hơn" }));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(getShopConversationMessages).toHaveBeenLastCalledWith("10", "10", expect.anything());
  });
});
