import { configureStore } from "@reduxjs/toolkit";
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { Provider } from "react-redux";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-toastify", () => ({
  toast: { error: vi.fn(), info: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));
vi.mock("socket.io-client", () => ({
  io: vi.fn(() => ({ disconnect: vi.fn(), emit: vi.fn(), off: vi.fn(), on: vi.fn() })),
}));
vi.mock("../../../src/services/chatBotService", () => ({
  sendMessage: vi.fn(),
}));
vi.mock("../../../src/services/chatService", () => ({
  createConversation: vi.fn(),
  getMessages: vi.fn(),
  sendMessage: vi.fn(),
}));

import Bot from "../../../src/components/ChatBot/Bot";
import ChatRealTime from "../../../src/components/ChatRealTime/ChatRealTime";
import { sendMessage as sendBotMessage } from "../../../src/services/chatBotService";
import { createConversation, getMessages } from "../../../src/services/chatService";

function BotHarness() {
  const [open, setOpen] = useState(false);
  return <Bot isOpen={open} onOpen={() => setOpen(true)} onToggle={setOpen} />;
}

function ChatHarness() {
  const [open, setOpen] = useState(false);
  return <ChatRealTime isOpen={open} onOpen={() => setOpen(true)} onToggle={setOpen} />;
}

describe("Chat widgets keyboard focus, Escape and media fallback (FE-20)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("manages Bot focus, toggles closed from launcher or Escape, and avoids /no-image.png", async () => {
    vi.mocked(sendBotMessage).mockResolvedValueOnce({
      data: {
        reply: "Mình gợi ý mẫu này",
        products: [{ id: "11", name: "Áo không ảnh", description: "Vải mát", price: "120000.0000", images: [] }],
      },
    } as never);

    render(<BotHarness />);

    const openButton = screen.getByRole("button", { name: "Mở trợ lý sản phẩm" });
    expect(openButton).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(openButton);
    const input = screen.getByRole("textbox", { name: "Nội dung cần tư vấn" });
    expect(input).toHaveFocus();
    expect(screen.getByRole("button", { name: "Đóng trợ lý sản phẩm" })).toHaveAttribute("aria-expanded", "true");

    fireEvent.change(input, { target: { value: "áo" } });
    fireEvent.submit(input.closest("form")!);

    expect(await screen.findByText("Áo không ảnh")).toBeVisible();
    expect(screen.getByRole("img", { name: "Áo không ảnh" })).toBeVisible();
    expect(document.querySelector('img[src="/no-image.png"]')).toBeNull();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("textbox", { name: "Nội dung cần tư vấn" })).toBeNull();
    expect(screen.getByRole("button", { name: "Mở trợ lý sản phẩm" })).toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: "Mở trợ lý sản phẩm" }));
    fireEvent.click(screen.getByRole("button", { name: "Đóng trợ lý sản phẩm" }));
    expect(screen.queryByRole("textbox", { name: "Nội dung cần tư vấn" })).toBeNull();
  });

  it("manages ChatRealTime focus, exposes aria-live messages, and closes on Escape", async () => {
    vi.mocked(createConversation).mockResolvedValue({
      data: { EC: 0, DT: { id: "5", customerId: "7" } },
    } as never);
    vi.mocked(getMessages).mockResolvedValue({
      data: { EC: 0, DT: [], pagination: { nextBeforeSeq: null } },
    } as never);

    const store = configureStore({
      reducer: {
        user: () => ({
          currentUser: { userId: "7", token: "customer-token", userRole: { name: "CUSTOMER" } },
        }),
      },
    });

    const { container } = render(
      <Provider store={store}>
        <ChatHarness />
      </Provider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Mở hỗ trợ trực tuyến" }));
    const input = await screen.findByRole("textbox", { name: "Tin nhắn hỗ trợ" });
    expect(input).toHaveFocus();
    expect(container.querySelector('.messages-container[aria-live="polite"]')).not.toBeNull();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("textbox", { name: "Tin nhắn hỗ trợ" })).toBeNull();
    expect(screen.getByRole("button", { name: "Mở hỗ trợ trực tuyến" })).toHaveFocus();
  });
});
