import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  open: vi.fn(), read: vi.fn(), send: vi.fn(),
  // The client library keeps `active` while it will reconnect by itself.
  socket: { active: true, connect: vi.fn(), disconnect: vi.fn(), emit: vi.fn(), on: vi.fn(), off: vi.fn() },
}));
vi.mock("react-redux", () => ({ useSelector: () => ({ currentUser: { userId: "7" } }) }));
vi.mock("socket.io-client", () => ({ io: () => api.socket }));
vi.mock("../../src/services/chatService", () => ({ createConversation: api.open, getMessages: api.read, sendMessage: api.send }));
vi.mock("react-toastify", () => ({ toast: { error: vi.fn() } }));
import ChatRealTime from "../../src/components/ChatRealTime/ChatRealTime";

const row = (seq: number) => ({ id: String(seq + 100), seq: String(seq), message: `Tin ${seq}`, conversationId: "11", senderType: "staff", createdAt: "2026-12-24T00:00:00.000Z" });
const page = (...seqs: number[]) => ({ data: { EC: 0, DT: seqs.map(row), pagination: { nextBeforeSeq: null } } });
const fire = async (event: string, payload?: unknown) => {
  await act(async () => { for (const [name, listener] of api.socket.on.mock.calls) if (name === event) listener(payload); });
};
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const alert = () => screen.queryByText(/Chưa đồng bộ được các tin nhắn mới/);

describe("chat after the server ends the connection", () => {
  beforeEach(async () => {
    vi.resetAllMocks(); vi.useFakeTimers({ shouldAdvanceTime: true });
    sessionStorage.clear(); sessionStorage.setItem("token", "customer-seven");
    api.socket.active = true;
    api.open.mockResolvedValue({ data: { EC: 0, DT: { id: "11", status: "open" } } });
    api.read.mockResolvedValue(page(1));
    render(<ChatRealTime isOpen />);
    await screen.findByText("Tin 1");
    await wait(0);
    api.socket.connect.mockClear(); api.socket.emit.mockClear(); api.read.mockClear();
  });
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it("reconnects by itself and recovers the messages it missed", async () => {
    api.socket.active = false;
    await fire("disconnect", "io server disconnect");
    await wait(1_000);
    expect(api.socket.connect).toHaveBeenCalledOnce();
    // Calling the API in the background would sign out a customer whose session just expired.
    expect(api.read).not.toHaveBeenCalled();
    api.read.mockResolvedValueOnce(page(1, 2));
    await fire("connect");
    expect(api.socket.emit).toHaveBeenCalledWith("join", "11");
    expect(await screen.findByText("Tin 2")).toBeInTheDocument();
    expect(alert()).not.toBeInTheDocument();
  });

  it("leaves reconnecting after a network failure to the client library", async () => {
    await fire("disconnect", "transport close");
    await fire("connect_error", new Error("websocket error"));
    await wait(10_000);
    expect(api.socket.connect).not.toHaveBeenCalled();
    expect(alert()).not.toBeInTheDocument();
  });

  it("tells the customer when the server refuses, keeps the draft and reconnects on request", async () => {
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Bản nháp" } });
    api.socket.active = false;
    await fire("connect_error", new Error("UNAUTHORIZED"));
    // The message list is scrolled to its end, so a notice inside it would be out of sight.
    expect(alert()!.closest(".message-input-area")).not.toBeNull();
    await wait(60_000);
    expect(api.socket.connect).not.toHaveBeenCalled();

    api.read.mockRejectedValueOnce(new Error("offline"));
    fireEvent.click(screen.getByRole("button", { name: "Thử đồng bộ hội thoại" }));
    await waitFor(() => expect(api.read).toHaveBeenCalledOnce());
    expect(await screen.findByText(/Chưa đồng bộ được các tin nhắn mới/)).toBeInTheDocument();
    expect(api.socket.connect).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Thử đồng bộ hội thoại" }));
    await waitFor(() => expect(api.socket.connect).toHaveBeenCalledOnce());
    expect(alert()).not.toBeInTheDocument();
    expect(screen.getByRole("textbox")).toHaveValue("Bản nháp");
  });

  it("keeps trying while the server cannot check access", async () => {
    api.socket.active = false;
    await fire("connect_error", new Error("AUTHORIZATION_UNAVAILABLE"));
    await wait(5_000);
    expect(api.socket.connect).toHaveBeenCalledOnce();
    await fire("connect_error", new Error("AUTHORIZATION_UNAVAILABLE"));
    await wait(5_000);
    expect(api.socket.connect).toHaveBeenCalledTimes(2);
    expect(alert()).not.toBeInTheDocument();
  });

  it("does not reconnect after the customer left the page", async () => {
    api.socket.active = false;
    await fire("disconnect", "io server disconnect");
    cleanup();
    await wait(10_000);
    expect(api.socket.connect).not.toHaveBeenCalled();
  });
});
