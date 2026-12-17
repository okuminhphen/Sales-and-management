import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  userId: "7", createConversation: vi.fn(), getMessages: vi.fn(), sendMessage: vi.fn(),
  socket: { connect: vi.fn(), disconnect: vi.fn(), emit: vi.fn(), on: vi.fn(), off: vi.fn() },
}));
vi.mock("react-redux", () => ({ useSelector: () => ({ currentUser: { userId: mocks.userId } }) }));
vi.mock("socket.io-client", () => ({ io: () => mocks.socket }));
vi.mock("../../src/services/chatService", () => ({
  createConversation: mocks.createConversation, getMessages: mocks.getMessages, sendMessage: mocks.sendMessage,
}));
vi.mock("react-toastify", () => ({ toast: { error: vi.fn() } }));
import ChatRealTime from "../../src/components/ChatRealTime/ChatRealTime";

const message = (id: string, text: string) => ({
  id, conversationId: "11", seq: "1", senderType: "customer", message: text, createdAt: "2026-10-16T00:00:00Z",
});

describe("chat account boundary", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    sessionStorage.setItem("token", "customer-7");
    mocks.userId = "7";
    mocks.createConversation.mockResolvedValue({ data: { EC: 0, DT: { id: "11" } } });
    mocks.getMessages.mockResolvedValue({ data: { EC: 0, DT: [] } });
  });

  it("clears old chat history and draft as soon as another customer takes over", async () => {
    mocks.getMessages.mockResolvedValueOnce({ data: { EC: 0, DT: [message("1", "Private customer seven")] } });
    const view = render(<ChatRealTime isOpen />);
    await screen.findByText("Private customer seven");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Private unsent draft" } });
    mocks.getMessages.mockImplementationOnce(() => new Promise(() => undefined));

    mocks.userId = "8";
    sessionStorage.setItem("token", "customer-8");
    view.rerender(<ChatRealTime isOpen />);

    expect(screen.queryByText("Private customer seven")).not.toBeInTheDocument();
    expect(screen.getByRole("textbox")).toHaveValue("");
  });

  it("ignores a previous account's late history and disconnected socket callback", async () => {
    let finishOld!: (value: unknown) => void;
    mocks.getMessages.mockImplementationOnce(() => new Promise(resolve => { finishOld = resolve; }));
    const view = render(<ChatRealTime isOpen />);
    await waitFor(() => expect(mocks.getMessages).toHaveBeenCalledTimes(1));
    const oldSocketHandler = mocks.socket.on.mock.calls.find(([event]) => event === "newMessage")![1];

    mocks.userId = "8";
    sessionStorage.setItem("token", "customer-8");
    view.rerender(<ChatRealTime isOpen />);
    await waitFor(() => expect(mocks.getMessages).toHaveBeenCalledTimes(2));
    await act(async () => {
      finishOld({ data: { EC: 0, DT: [message("2", "Late old history")] } });
      oldSocketHandler(message("3", "Late old socket"));
    });

    expect(screen.queryByText("Late old history")).not.toBeInTheDocument();
    expect(screen.queryByText("Late old socket")).not.toBeInTheDocument();
  });

  it("does not insert an old send acknowledgement into the next customer's chat", async () => {
    let acknowledge!: (value: unknown) => void;
    mocks.sendMessage.mockImplementationOnce(() => new Promise(resolve => { acknowledge = resolve; }));
    const view = render(<ChatRealTime isOpen />);
    await waitFor(() => expect(mocks.getMessages).toHaveBeenCalledTimes(1));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Old customer message" } });
    fireEvent.click(screen.getByRole("button", { name: "Gửi tin nhắn" }));
    await waitFor(() => expect(mocks.sendMessage).toHaveBeenCalledTimes(1));

    mocks.userId = "8";
    sessionStorage.setItem("token", "customer-8");
    view.rerender(<ChatRealTime isOpen />);
    await waitFor(() => expect(mocks.getMessages).toHaveBeenCalledTimes(2));
    await act(async () => { acknowledge({ data: { EC: 0, DT: message("4", "Old customer message") } }); });

    expect(screen.queryByText("Old customer message")).not.toBeInTheDocument();
    expect(screen.getByRole("textbox")).toHaveValue("");
  });
});
