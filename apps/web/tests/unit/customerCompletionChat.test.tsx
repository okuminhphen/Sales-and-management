import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  open: vi.fn(), read: vi.fn(), send: vi.fn(),
  socket: { connect: vi.fn(), disconnect: vi.fn(), emit: vi.fn(), on: vi.fn(), off: vi.fn() },
}));
vi.mock("react-redux", () => ({ useSelector: () => ({ currentUser: { userId: "7" } }) }));
vi.mock("socket.io-client", () => ({ io: () => api.socket }));
vi.mock("../../src/services/chatService", () => ({ createConversation: api.open, getMessages: api.read, sendMessage: api.send }));
vi.mock("react-toastify", () => ({ toast: { error: vi.fn() } }));
import ChatRealTime from "../../src/components/ChatRealTime/ChatRealTime";

const row = (seq: number) => ({ id: String(seq + 100), seq: String(seq), message: `Tin hỗ trợ ${seq}`, conversationId: "11", senderType: "staff", createdAt: "2026-10-22T00:00:00.000Z" });
const page = (seqs: number[], nextBeforeSeq: string | null = null) => ({ data: { EC: 0, DT: seqs.map(row), pagination: { nextBeforeSeq } } });
// The component subscribes to "connect" in a passive effect, which can run after the history is already on screen.
const reconnect = async () => {
  const listener = await waitFor(() => {
    const registered = api.socket.on.mock.calls.filter(([event]) => event === "connect").at(-1)?.[1];
    expect(registered).toBeTypeOf("function");
    return registered;
  });
  act(() => { listener(); });
};

describe("customer support history completion", () => {
  beforeEach(() => {
    vi.resetAllMocks(); sessionStorage.clear(); sessionStorage.setItem("token", "customer-seven");
    api.open.mockResolvedValue({ data: { EC: 0, DT: { id: "11", status: "open" } } });
    api.read.mockResolvedValue(page([]));
  });

  it("recovers replies missed while disconnected, including a gap larger than one history page", async () => {
    api.read.mockResolvedValueOnce(page([1]))
      .mockResolvedValueOnce(page(Array.from({ length: 50 }, (_, index) => index + 52), "52"))
      .mockResolvedValueOnce(page(Array.from({ length: 50 }, (_, index) => index + 2), "2"))
      .mockResolvedValueOnce(page([1]));
    render(<ChatRealTime isOpen />);
    await screen.findByText("Tin hỗ trợ 1");
    fireEvent.change(screen.getByRole("textbox", { name: "Tin nhắn hỗ trợ" }), { target: { value: "Bản nháp còn giữ" } });
    await reconnect();
    await screen.findByText("Tin hỗ trợ 2");
    expect(screen.getByText("Tin hỗ trợ 101")).toBeInTheDocument();
    expect(screen.getAllByText("Tin hỗ trợ 1")).toHaveLength(1);
    expect(screen.getByRole("textbox", { name: "Tin nhắn hỗ trợ" })).toHaveValue("Bản nháp còn giữ");
    expect(api.send).not.toHaveBeenCalled();
    expect(api.open).toHaveBeenCalledTimes(1);
  });

  it("loads older history with the existing server cursor without dropping recent messages", async () => {
    api.read.mockResolvedValueOnce(page([51, 52], "51")).mockResolvedValueOnce(page([49, 50]));
    render(<ChatRealTime isOpen />);
    await screen.findByText("Tin hỗ trợ 52");
    fireEvent.click(screen.getByRole("button", { name: "Tải tin nhắn cũ hơn" }));
    await screen.findByText("Tin hỗ trợ 49");
    expect(api.read).toHaveBeenLastCalledWith("11", "51");
    expect(screen.getByText("Tin hỗ trợ 52")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Tải tin nhắn cũ hơn" })).not.toBeInTheDocument();
    expect(api.open).toHaveBeenCalledTimes(1);
  });

  it("retries a failed older page at the same cursor and retains the draft and loaded messages", async () => {
    api.read.mockResolvedValueOnce(page([51, 52], "51"))
      .mockRejectedValueOnce(new Error("History unavailable"))
      .mockResolvedValueOnce(page([49, 50]));
    render(<ChatRealTime isOpen />);
    await screen.findByText("Tin hỗ trợ 52");
    const input = screen.getByRole("textbox", { name: "Tin nhắn hỗ trợ" });
    fireEvent.change(input, { target: { value: "Đang soạn tin" } });
    fireEvent.click(screen.getByRole("button", { name: "Tải tin nhắn cũ hơn" }));
    fireEvent.click(await screen.findByRole("button", { name: "Thử tải lại tin nhắn cũ" }));
    await screen.findByText("Tin hỗ trợ 49");
    expect(input).toHaveValue("Đang soạn tin");
    expect(screen.getByText("Tin hỗ trợ 52")).toBeInTheDocument();
    expect(api.read).toHaveBeenLastCalledWith("11", "51");
    expect(api.send).not.toHaveBeenCalled();
  });

  it("offers read-only recovery after reconnect reconciliation fails", async () => {
    api.read.mockResolvedValueOnce(page([1])).mockRejectedValueOnce(new Error("Reconnect history unavailable"))
      .mockResolvedValueOnce(page([1, 2]));
    render(<ChatRealTime isOpen />);
    await screen.findByText("Tin hỗ trợ 1");
    fireEvent.change(screen.getByRole("textbox", { name: "Tin nhắn hỗ trợ" }), { target: { value: "Giữ tin nhắn chưa gửi" } });
    await reconnect();
    fireEvent.click(await screen.findByRole("button", { name: "Thử đồng bộ hội thoại" }));
    await screen.findByText("Tin hỗ trợ 2");
    expect(screen.getByText("Tin hỗ trợ 1")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Tin nhắn hỗ trợ" })).toHaveValue("Giữ tin nhắn chưa gửi");
    expect(api.send).not.toHaveBeenCalled();
    expect(api.open).toHaveBeenCalledTimes(1);
  });

  it("finishes the original offline gap after a later reconciliation page fails", async () => {
    api.read.mockResolvedValueOnce(page([1]))
      .mockResolvedValueOnce(page([51, 52], "51"))
      .mockRejectedValueOnce(new Error("Older gap page unavailable"))
      .mockResolvedValueOnce(page([51, 52], "51"))
      .mockResolvedValueOnce(page([1, 2]));
    render(<ChatRealTime isOpen />); await screen.findByText("Tin hỗ trợ 1");
    await reconnect();
    fireEvent.click(await screen.findByRole("button", { name: "Thử đồng bộ hội thoại" }));
    await screen.findByText("Tin hỗ trợ 2");
    expect(screen.getByText("Tin hỗ trợ 52")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Thử đồng bộ hội thoại" })).not.toBeInTheDocument();
  });

  it("stops a nonadvancing cursor with retry feedback instead of an endless reconciliation loop", async () => {
    api.read.mockResolvedValueOnce(page([1]))
      .mockResolvedValueOnce(page([51, 52], "51"))
      .mockResolvedValue(page([49, 50], "51"));
    render(<ChatRealTime isOpen />); await screen.findByText("Tin hỗ trợ 1");
    await reconnect();
    await screen.findByRole("button", { name: "Thử đồng bộ hội thoại" });
    expect(api.read).toHaveBeenCalledTimes(3);
    expect(screen.getByText("Tin hỗ trợ 1")).toBeInTheDocument();
    expect(api.send).not.toHaveBeenCalled();
  });

  it("keeps the original gap boundary when another reconnect and live reply arrive during reconciliation", async () => {
    const sequence = (first: number, last: number) => Array.from({ length: last - first + 1 }, (_, index) => first + index);
    let finishFirstGap!: (value: ReturnType<typeof page>) => void;
    const pendingFirstGap = new Promise<ReturnType<typeof page>>(resolve => { finishFirstGap = resolve; });
    api.read.mockResolvedValueOnce(page(sequence(1, 50)))
      .mockResolvedValueOnce(page(sequence(101, 150), "101"))
      .mockReturnValueOnce(pendingFirstGap)
      .mockResolvedValueOnce(page(sequence(1, 50)))
      .mockResolvedValueOnce(page(sequence(302, 351), "302"))
      .mockResolvedValueOnce(page(sequence(252, 301), "252"))
      .mockResolvedValueOnce(page(sequence(202, 251), "202"))
      .mockResolvedValueOnce(page(sequence(152, 201), "152"))
      .mockResolvedValueOnce(page(sequence(102, 151), "102"))
      .mockResolvedValueOnce(page(sequence(52, 101), "52"))
      .mockResolvedValueOnce(page(sequence(2, 51), "2"));
    render(<ChatRealTime isOpen />); await screen.findByText("Tin hỗ trợ 50");
    await reconnect();
    await waitFor(() => expect(api.read).toHaveBeenCalledTimes(3));
    await reconnect();
    const incoming = api.socket.on.mock.calls.find(([event]) => event === "newMessage")![1];
    act(() => { incoming(row(351)); });
    await act(async () => { finishFirstGap(page(sequence(51, 100), "51")); });
    await screen.findByText("Tin hỗ trợ 151");
    expect(screen.getAllByText("Tin hỗ trợ 351")).toHaveLength(1);
    expect(screen.getByText("Tin hỗ trợ 50")).toBeInTheDocument();
    expect(screen.getByText("Tin hỗ trợ 301")).toBeInTheDocument();
    expect(api.send).not.toHaveBeenCalled();
  });

  it("does not mistake an HTTP acknowledgement during a socket outage for fully synchronized history", async () => {
    const sequence = (first: number, last: number) => Array.from({ length: last - first + 1 }, (_, index) => first + index);
    api.read.mockResolvedValueOnce(page([1]))
      .mockResolvedValueOnce(page(sequence(152, 201), "152"))
      .mockResolvedValueOnce(page(sequence(102, 151), "102"))
      .mockResolvedValueOnce(page(sequence(52, 101), "52"))
      .mockResolvedValueOnce(page(sequence(2, 51), "2"))
      .mockResolvedValueOnce(page([1]));
    api.send.mockResolvedValue({ data: { EC: 0, DT: { ...row(201), senderType: "customer" } } });
    render(<ChatRealTime isOpen />); await screen.findByText("Tin hỗ trợ 1");
    const disconnected = api.socket.on.mock.calls.find(([event]) => event === "disconnect")?.[1];
    act(() => { disconnected?.("transport close"); });
    fireEvent.change(screen.getByRole("textbox", { name: "Tin nhắn hỗ trợ" }), { target: { value: "Tin hỗ trợ 201" } });
    fireEvent.click(screen.getByRole("button", { name: "Gửi tin nhắn" }));
    await screen.findByText("Tin hỗ trợ 201");
    await reconnect();
    await screen.findByText("Tin hỗ trợ 2");
    expect(screen.getAllByText("Tin hỗ trợ 201")).toHaveLength(1);
    expect(api.send).toHaveBeenCalledTimes(1);
  });
});
