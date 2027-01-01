import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
const api = vi.hoisted(() => ({ open: vi.fn(), read: vi.fn(), send: vi.fn(), socket: { connect: vi.fn(), disconnect: vi.fn(), emit: vi.fn(), on: vi.fn(), off: vi.fn() } }));
vi.mock("react-redux", () => ({ useSelector: () => ({ currentUser: { userId: "7" } }) }));
vi.mock("socket.io-client", () => ({ io: () => api.socket }));
vi.mock("../../src/services/chatService", () => ({ createConversation: api.open, getMessages: api.read, sendMessage: api.send }));
vi.mock("react-toastify", () => ({ toast: { error: vi.fn() } }));
import ChatRealTime from "../../src/components/ChatRealTime/ChatRealTime";
const row = (id: string, seq: string, message: string, conversationId = "11") => ({ id, seq, message, conversationId, senderType: "staff", createdAt: "2026-10-19T00:00:00.000Z" });
function deferred() { let resolve!: (value: unknown) => void; const promise = new Promise(yes => { resolve = yes; }); return { promise, resolve }; }
const eventHandler = () => api.socket.on.mock.calls.find(([event]) => event === "newMessage")![1] as (message: ReturnType<typeof row>) => void;

describe("same-session realtime recovery", () => {
  beforeEach(() => { vi.clearAllMocks(); sessionStorage.clear(); sessionStorage.setItem("token", "customer-seven"); api.open.mockResolvedValue({ data: { EC: 0, DT: { id: "11" } } }); api.read.mockResolvedValue({ data: { EC: 0, DT: [] } }); });

  it("merges live messages with a late history response so an acknowledged live message does not disappear", async () => {
    const history = deferred(); api.read.mockReturnValueOnce(history.promise);
    render(<ChatRealTime isOpen />);
    await waitFor(() => expect(api.read).toHaveBeenCalledOnce());
    act(() => { eventHandler()(row("22", "2", "Live message while history loads")); });
    await screen.findByText("Live message while history loads");
    await act(async () => { history.resolve({ data: { EC: 0, DT: [row("21", "1", "Older history")] } }); });
    expect(screen.getByText("Live message while history loads")).toBeInTheDocument();
    expect(screen.getByText("Older history")).toBeInTheDocument();
  });

  it("does not show a stale socket event belonging to another conversation", async () => {
    render(<ChatRealTime isOpen />); await waitFor(() => expect(api.read).toHaveBeenCalledOnce());
    act(() => { eventHandler()(row("30", "1", "Different conversation private text", "99")); });
    expect(screen.queryByText("Different conversation private text")).not.toBeInTheDocument();
  });

  it("rejoins the current room after a transport reconnection without resending a message", async () => {
    render(<ChatRealTime isOpen />); await waitFor(() => expect(api.socket.emit).toHaveBeenCalledWith("join", "11"));
    const initialJoins = api.socket.emit.mock.calls.filter(([event]) => event === "join").length;
    const reconnect = api.socket.on.mock.calls.find(([event]) => event === "connect")?.[1];
    expect(reconnect, "A fresh socket connection must restore the selected room").toBeTypeOf("function");
    act(() => { reconnect(); });
    expect(api.socket.emit.mock.calls.filter(([event]) => event === "join")).toHaveLength(initialJoins + 1);
    expect(api.send).not.toHaveBeenCalled();
  });

  it("enforces the API's 5000-character limit at the realtime message input", async () => {
    render(<ChatRealTime isOpen />); await waitFor(() => expect(api.read).toHaveBeenCalledOnce());
    const input = screen.getByRole("textbox", { name: "Tin nhắn hỗ trợ" });
    expect(input).toHaveAttribute("maxlength", "5000");
    fireEvent.change(input, { target: { value: "<script>alert('x')</script> Tiếng Việt 😊" } });
    expect(input).toHaveValue("<script>alert('x')</script> Tiếng Việt 😊");
  });

  it.each(["open", "read"] as const)("offers retry and blocks sending after an unacknowledged %s response", async boundary => {
    api[boundary].mockResolvedValueOnce({ data: { EC: 1, DT: null } });
    render(<ChatRealTime isOpen />);
    const retry = await screen.findByRole("button", { name: "Thử tải lại hội thoại" });
    fireEvent.change(screen.getByRole("textbox", { name: "Tin nhắn hỗ trợ" }), { target: { value: "Giữ nội dung cần gửi" } });
    expect(screen.getByRole("button", { name: "Gửi tin nhắn" })).toBeDisabled();
    fireEvent.click(retry);
    await waitFor(() => expect(screen.getByRole("button", { name: "Gửi tin nhắn" })).not.toBeDisabled());
  });

  it("labels staff replies as Cửa hàng and reloads messages when reopened or back online", async () => {
    api.read
      .mockResolvedValueOnce({ data: { EC: 0, DT: [row("21", "1", "Xin chào anh chị")] } })
      .mockResolvedValueOnce({ data: { EC: 0, DT: [row("21", "1", "Xin chào anh chị"), row("22", "2", "Đơn đã sẵn sàng")] } })
      .mockResolvedValueOnce({ data: { EC: 0, DT: [row("21", "1", "Xin chào anh chị"), row("22", "2", "Đơn đã sẵn sàng"), row("23", "3", "Cảm ơn quý khách")] } });

    const { rerender } = render(<ChatRealTime isOpen />);
    expect(await screen.findByText("Xin chào anh chị")).toBeInTheDocument();
    expect(screen.getByText("Cửa hàng")).toBeInTheDocument();

    rerender(<ChatRealTime isOpen={false} />);
    rerender(<ChatRealTime isOpen />);
    expect(await screen.findByText("Đơn đã sẵn sàng")).toBeInTheDocument();

    act(() => { window.dispatchEvent(new Event("online")); });
    expect(await screen.findByText("Cảm ơn quý khách")).toBeInTheDocument();
  });
});
