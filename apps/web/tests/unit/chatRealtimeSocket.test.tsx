import axios from "axios";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  socket: {
    connect: vi.fn(),
    disconnect: vi.fn(),
    emit: vi.fn(),
    on: vi.fn(),
  },
  io: vi.fn(),
  useSelector: vi.fn(),
  createConversation: vi.fn(),
  getMessages: vi.fn(),
  sendMessage: vi.fn(),
}));

mocks.io.mockImplementation(() => mocks.socket);

vi.mock("socket.io-client", () => ({ io: mocks.io }));
vi.mock("react-redux", () => ({ useSelector: mocks.useSelector }));
vi.mock("../../src/services/chatService", () => ({
  createConversation: mocks.createConversation,
  getMessages: mocks.getMessages,
  sendMessage: mocks.sendMessage,
}));

import ChatRealTime from "../../src/components/ChatRealTime/ChatRealTime";

describe("ChatRealTime socket lifecycle", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    mocks.createConversation.mockResolvedValue({
      data: { EC: 0, DT: { id: "11", status: "open" } },
    });
    mocks.getMessages.mockResolvedValue({ data: { EC: 0, DT: [] } });
  });

  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });

  it.each(["active", "idle", "refused"])("renews a disconnected socket once and keeps the browser session (%s)", async state => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const jwt = (iat: number) => "header." + btoa(JSON.stringify({
      sid: "4dd7ca50-f01d-4c8a-a7b7-a88c63540fff", iat, exp: iat + 900,
    })) + ".signature";
    const token = jwt(100);
    sessionStorage.setItem("token", token);
    mocks.useSelector.mockReturnValue({ currentUser: { userId: "7" } });
    const call = vi.spyOn(axios, "post").mockResolvedValue({ data: { DT: { token: jwt(1000) } } });
    if (state === "refused") call.mockRejectedValue({ response: { status: 401 } });
    render(<ChatRealTime isOpen />);
    await waitFor(() => expect(mocks.socket.connect).toHaveBeenCalled());
    mocks.socket.connect.mockClear();
    fireEvent.keyDown(window, { key: "a" });
    vi.setSystemTime(Date.now() + (state === "idle" ? 121 : 16) * 60_000);
    const fire = (name: string, payload?: unknown) =>
      act(async () => { mocks.socket.on.mock.calls.find(([event]) => event === name)?.[1](payload); });
    await fire("session_expired");
    await fire("disconnect", "io server disconnect");
    expect(call).toHaveBeenCalledTimes(state === "idle" ? 0 : 1);
    if (state === "active") {
      expect(mocks.socket.connect).toHaveBeenCalledOnce();
      expect(mocks.io.mock.calls[0][1].auth.token).toBe(jwt(1000));
    } else {
      expect(mocks.socket.connect).not.toHaveBeenCalled();
      expect(screen.getByRole("button", { name: "Thử đồng bộ hội thoại" })).toBeVisible();
      expect(sessionStorage.getItem("token")).toBe(token);
    }
  });

  it("retains a failed draft and reuses its client message ID until the API acknowledges it", async () => {
    sessionStorage.setItem("token", "signed-token");
    mocks.useSelector.mockReturnValue({ currentUser: { userId: "7" } });
    mocks.sendMessage.mockRejectedValueOnce(new Error("Lost acknowledgement"));
    render(<ChatRealTime isOpen onToggle={vi.fn()} onOpen={vi.fn()} />);
    await waitFor(() => expect(mocks.getMessages).toHaveBeenCalledWith("11"));
    const input = screen.getByRole("textbox", { name: "Tin nhắn hỗ trợ" });
    fireEvent.change(input, { target: { value: "Xin hỗ trợ" } });
    fireEvent.click(screen.getByRole("button", { name: "Gửi tin nhắn" }));
    await waitFor(() => expect(mocks.sendMessage).toHaveBeenCalledTimes(1));
    expect(input).toHaveValue("Xin hỗ trợ");
    const intent = mocks.sendMessage.mock.calls[0][1];
    mocks.sendMessage.mockResolvedValueOnce({ data: { EC: 0, DT: { id: "12", conversationId: "11", seq: "1", senderType: "customer", message: "Xin hỗ trợ", createdAt: new Date().toISOString() } } });
    fireEvent.click(screen.getByRole("button", { name: "Gửi tin nhắn" }));
    await waitFor(() => expect(input).toHaveValue(""));
    expect(mocks.sendMessage.mock.calls[1][1]).toEqual(intent);
    expect(screen.getAllByText("Xin hỗ trợ")).toHaveLength(1);
  });

  it("does not start a Socket.IO handshake for an anonymous visitor", () => {
    mocks.useSelector.mockReturnValue({ currentUser: null });

    const { container } = render(
      <ChatRealTime isOpen={false} onToggle={vi.fn()} onOpen={vi.fn()} />,
    );

    expect(container).toBeEmptyDOMElement();
    expect(mocks.io).not.toHaveBeenCalled();
  });

  it("defers an authenticated handshake so React development cleanup can cancel it", () => {
    vi.useFakeTimers();
    sessionStorage.setItem("token", "signed-token");
    mocks.useSelector.mockReturnValue({ currentUser: { userId: "7" } });

    const { unmount } = render(
      <ChatRealTime isOpen={false} onToggle={vi.fn()} onOpen={vi.fn()} />,
    );

    expect(mocks.io).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({
      autoConnect: false,
      auth: { token: "signed-token" },
    }));
    expect(mocks.socket.connect).not.toHaveBeenCalled();
    vi.runOnlyPendingTimers();
    expect(mocks.socket.connect).toHaveBeenCalledOnce();

    unmount();
    expect(mocks.socket.disconnect).toHaveBeenCalledOnce();
    vi.useRealTimers();
  });

  it("renders one V2 socket message and ignores a replay with the same message ID", async () => {
    sessionStorage.setItem("token", "signed-token");
    mocks.useSelector.mockReturnValue({ currentUser: { userId: "7" } });

    render(<ChatRealTime isOpen onToggle={vi.fn()} onOpen={vi.fn()} />);
    await waitFor(() => expect(mocks.getMessages).toHaveBeenCalledWith("11"));
    const handler = mocks.socket.on.mock.calls.find(([event]) => event === "newMessage")?.[1];

    await act(async () => {
      handler({ id: "m1", conversationId: "11", senderType: "customer", message: "Xin chào", createdAt: new Date().toISOString() });
      handler({ id: "m1", conversationId: "11", senderType: "customer", message: "Xin chào", createdAt: new Date().toISOString() });
    });

    expect(screen.getAllByText("Xin chào")).toHaveLength(1);
  });
});
