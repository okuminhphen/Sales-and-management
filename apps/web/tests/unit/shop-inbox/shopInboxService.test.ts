import { AxiosError, type AxiosResponse } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { adminApi } from "../../../src/middlewares/axiosConfig";
import {
  applyThreadRefresh,
  senderLabel,
} from "../../../src/pages/ShopInboxPage/inboxUtils";
import {
  getShopConversationMessages,
  getShopInboxCount,
  listShopConversations,
  markShopConversationHandled,
  sendShopReply,
  shopInboxProblem,
  type InboxConversation,
  type InboxMessage,
} from "../../../src/services/shopInboxService";

vi.mock("../../../src/middlewares/axiosConfig", () => ({
  adminApi: { get: vi.fn(), post: vi.fn(), put: vi.fn() },
}));

const conv: InboxConversation = {
  id: "10",
  customer: { id: "20", name: "Nguyễn Lan" },
  lastMessage: { seq: "5", senderType: "customer", preview: "Còn hàng không?", createdAt: "2026-12-25T08:00:00.000Z" },
  needsReply: true,
};

const msg = (id: string, seq: string, senderType: InboxMessage["senderType"] = "customer"): InboxMessage => ({
  id, seq, senderType, senderName: senderType === "staff" ? "Minh" : null,
  content: `Tin ${seq}`, createdAt: "2026-12-25T08:00:00.000Z",
});

const apiErr = (status: number, code: string) =>
  new AxiosError(code, String(status), undefined, undefined, { status, data: { error: { code } } } as AxiosResponse);

describe("shopInboxService contract validation & inboxUtils", () => {
  beforeEach(() => { vi.resetAllMocks(); });

  it("validates conversation list, count, messages, reply with seenSeq, and handled endpoints", async () => {
    vi.mocked(adminApi.get)
      .mockResolvedValueOnce({ data: { data: { conversations: [conv], nextCursor: "c1" } } } as never)
      .mockResolvedValueOnce({ data: { data: { needsReply: 4 } } } as never)
      .mockResolvedValueOnce({ data: { data: { conversation: conv, messages: [msg("1", "5")], nextBeforeSeq: null } } } as never);
    vi.mocked(adminApi.post).mockResolvedValueOnce({ data: { data: msg("2", "6", "staff") } } as never);
    vi.mocked(adminApi.put).mockResolvedValueOnce({ data: { data: { ...conv, needsReply: false } } } as never);

    expect(await listShopConversations({ filter: "needs_reply", q: "Lan", limit: 20 })).toEqual({
      conversations: [conv], nextCursor: "c1",
    });
    expect(await getShopInboxCount()).toBe(4);
    expect(await getShopConversationMessages("10")).toEqual({
      conversation: conv, messages: [msg("1", "5")], nextBeforeSeq: null,
    });
    expect(await sendShopReply("10", { clientMessageId: "k1", content: "Chào bạn", seenSeq: "5" }))
      .toEqual(msg("2", "6", "staff"));
    expect(adminApi.post).toHaveBeenCalledWith("/conversations/10/messages", {
      clientMessageId: "k1", content: "Chào bạn", seenSeq: "5",
    });
    expect(await markShopConversationHandled("10", "5")).toEqual({ ...conv, needsReply: false });
    expect(adminApi.put).toHaveBeenCalledWith("/conversations/10/handled", { seq: "5" });
  });

  it("rejects malformed payloads and translates CONVERSATION_NOT_SENDABLE and standard errors", async () => {
    vi.mocked(adminApi.get).mockResolvedValueOnce({ data: { data: { needsReply: -1 } } } as never);
    await expect(getShopInboxCount()).rejects.toThrow("Invalid conversation count payload");

    vi.mocked(adminApi.get).mockResolvedValueOnce({ data: { data: { conversations: [{ id: "bad" }], nextCursor: null } } } as never);
    await expect(listShopConversations({ filter: "all" })).rejects.toThrow("Invalid conversation list payload");

    expect(shopInboxProblem(apiErr(409, "CONVERSATION_NOT_SENDABLE"), "fallback"))
      .toBe("Khách này hiện không nhận được tin nhắn.");
    expect(shopInboxProblem(apiErr(403, "FORBIDDEN"), "fallback")).toContain("quyền");
    expect(shopInboxProblem(apiErr(404, "CONVERSATION_NOT_FOUND"), "fallback")).toContain("Không tìm thấy");
  });

  it("replaces messages and adopts nextBeforeSeq when a refresh leaves a sequence gap", () => {
    const contiguous = applyThreadRefresh([msg("1", "1"), msg("2", "2")], [msg("2", "2"), msg("3", "3")], "2", null);
    expect(contiguous.messages.map((m) => m.seq)).toEqual(["1", "2", "3"]);
    expect(contiguous.nextBeforeSeq).toBeNull();

    const gapped = applyThreadRefresh([msg("1", "1"), msg("2", "2")], [msg("10", "10"), msg("11", "11")], "10", null);
    expect(gapped.messages.map((m) => m.seq)).toEqual(["10", "11"]);
    expect(gapped.nextBeforeSeq).toBe("10");

    expect(senderLabel("customer")).toBe("Khách hàng");
    expect(senderLabel("staff", "Minh")).toBe("Cửa hàng · Minh");
    expect(senderLabel("staff", null)).toBe("Cửa hàng");
  });
});
