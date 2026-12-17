import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
const api = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("../../src/services/chatBotService", () => ({ sendMessage: api.send }));
import Bot from "../../src/components/ChatBot/Bot";
function deferred() { let resolve!: (value: unknown) => void; const promise = new Promise(yes => { resolve = yes; }); return { promise, resolve }; }
const app = () => <Bot isOpen onOpen={vi.fn()} onToggle={vi.fn()} />;
describe("bot failure recovery", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it("preserves a failed message as an editable draft and does not append a duplicate on explicit retry", async () => {
    api.send.mockRejectedValueOnce(new Error("AI timeout")).mockResolvedValueOnce({ data: { reply: "Có sản phẩm phù hợp", products: [] } });
    render(app());
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "Tìm áo sơ mi tiếng Việt 😊" } });
    fireEvent.submit(input.closest("form")!);
    await screen.findByRole("alert");
    expect(input).toHaveValue("Tìm áo sơ mi tiếng Việt 😊");
    fireEvent.submit(input.closest("form")!);
    await screen.findByText("Có sản phẩm phù hợp");
    expect(screen.getAllByText("Tìm áo sơ mi tiếng Việt 😊")).toHaveLength(1);
    expect(input).toHaveValue("");
  });

  it("prevents two submissions in the same tick from sending or rendering two identical user messages", async () => {
    const pending = deferred(); api.send.mockReturnValue(pending.promise);
    render(app());
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "Một yêu cầu tư vấn" } });
    const form = input.closest("form")!;
    act(() => { form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    expect(api.send).toHaveBeenCalledTimes(1);
    await act(async () => { pending.resolve({ data: { reply: "Đã nhận", products: [] } }); });
    expect(screen.getAllByText("Một yêu cầu tư vấn")).toHaveLength(1);
  });

  it("renders Vietnamese and script-like content as text, retaining history after another request fails", async () => {
    const text = "<script>window.chatInjected = true</script> Tiếng Việt 😊";
    api.send.mockResolvedValueOnce({ data: { reply: text, products: [] } }).mockRejectedValueOnce(new Error("503"));
    const view = render(app()); const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "Xin chào" } }); fireEvent.submit(input.closest("form")!);
    await screen.findByText(text);
    expect(view.container.querySelector("script")).toBeNull();
    expect(input).toHaveAttribute("maxlength", "2000");
    fireEvent.change(input, { target: { value: "Hỏi tiếp" } }); fireEvent.submit(input.closest("form")!);
    await screen.findByRole("alert"); expect(screen.getByText(text)).toBeInTheDocument();
  });
});
