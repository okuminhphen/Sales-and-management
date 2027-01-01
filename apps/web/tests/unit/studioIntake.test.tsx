import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

const post = vi.hoisted(() => vi.fn());
vi.hoisted(() => vi.stubEnv("VITE_STORE_ASSISTANT_ENABLED", "true"));
vi.mock("../../src/middlewares/axiosConfig", async (original) => ({ ...await original<object>(), customerApi: { post, get: vi.fn() } }));
const { CreateStore } = await import("../../src/pages/StoreStudio/CreateStore");

const industries = [{ code: "fashion", label: "Thời trang", categories: [] }, { code: "furniture", label: "Nội thất", categories: [] }, { code: "general", label: "Tổng hợp", categories: [] }];
const words = "Bán đồ cho người mới dọn nhà";
const open = () => render(<MemoryRouter><CreateStore industries={industries} /></MemoryRouter>);
const describeShop = (text = words) => fireEvent.change(screen.getByLabelText("Mô tả cửa hàng"), { target: { value: text } });
const ask = () => fireEvent.click(screen.getByRole("button", { name: "Gợi ý từ mô tả" }));
const answer = (data: object) => post.mockResolvedValueOnce({ data: { data } });
const refuse = (status: number, code: string) => post.mockRejectedValueOnce({ isAxiosError: true, response: { status, data: { error: { code } } } });
const chosen = () => (screen.queryAllByRole("radio", { checked: true })[0] as HTMLInputElement | undefined)?.value;
afterEach(() => { post.mockReset(); sessionStorage.clear(); });

describe("asking the assistant about a new shop", () => {
  it("says where the description goes, then fills the form without creating anything", async () => {
    answer({ outcome: "suggestion", industryCode: "furniture", name: "Nhà Mới", reason: "Khách mua đồ cho căn nhà." });
    open();
    expect(screen.getByText(/gửi tới dịch vụ AI/)).toBeVisible();
    describeShop(); ask();
    expect(await screen.findByText(/Khách mua đồ cho căn nhà\./)).toBeVisible();
    expect(screen.getByLabelText("Tên cửa hàng")).toHaveValue("Nhà Mới");
    expect(chosen()).toBe("furniture");
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith("/store-intake", { description: words }, expect.objectContaining({ timeout: 45_000 }));
  });

  it("keeps a name the owner typed", async () => {
    answer({ outcome: "suggestion", industryCode: "furniture", name: "Nhà Mới", reason: "Đồ gia đình." });
    open();
    fireEvent.change(screen.getByLabelText("Tên cửa hàng"), { target: { value: "Của Tôi" } });
    describeShop(); ask();
    await screen.findByText(/Đồ gia đình\./);
    expect(screen.getByLabelText("Tên cửa hàng")).toHaveValue("Của Tôi");
  });

  it("asks one question with choices", async () => {
    answer({ outcome: "question", question: "Bạn bán món nào nhiều nhất?", choices: [{ label: "Bàn ghế", industryCode: "furniture" }, { label: "Quần áo", industryCode: "fashion" }] });
    open(); describeShop(); ask();
    const group = await screen.findByRole("group", { name: "Bạn bán món nào nhiều nhất?" });
    expect(chosen()).toBeUndefined();
    fireEvent.click(within(group).getByRole("button", { name: "Quần áo" }));
    expect(chosen()).toBe("fashion");
    expect(screen.queryByRole("group", { name: "Bạn bán món nào nhiều nhất?" })).toBeNull();
    expect(post).toHaveBeenCalledTimes(1);
  });

  it("says plainly that a trade has no solution and keeps the words", async () => {
    refuse(422, "UNSUPPORTED_INDUSTRY");
    open(); describeShop("Tôi sửa xe tại nhà"); ask();
    expect(await screen.findByText(/chưa hỗ trợ/i)).toBeVisible();
    expect(screen.getByLabelText("Mô tả cửa hàng")).toHaveValue("Tôi sửa xe tại nhà");
    expect(chosen()).toBeUndefined();
  });

  it.each([[503, "ASSISTANT_UNAVAILABLE"], [429, "RATE_LIMITED"], [0, ""]])("falls back to the samples on the device after %s", async (status, code) => {
    if (status) refuse(status, code); else post.mockRejectedValueOnce(new Error("Network Error"));
    open(); describeShop("Shop Nếp, bán sofa và bàn gỗ"); ask();
    expect(await screen.findByText(/mẫu có sẵn trên thiết bị/i)).toHaveTextContent(status === 429 ? /hết lượt/i : /chưa trả lời/i);
    expect(chosen()).toBe("furniture");
    expect(screen.getByLabelText("Tên cửa hàng")).toHaveValue("Nếp");
  });

  it("does not ask twice and forgets an answer to words that changed", async () => {
    let finish!: (value: object) => void;
    post.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    open(); describeShop(); ask();
    const button = await screen.findByRole("button", { name: /Gợi ý từ mô tả|Đang/ });
    fireEvent.click(button);
    expect(post).toHaveBeenCalledTimes(1);
    const { signal } = post.mock.calls[0][2] as { signal: AbortSignal };
    describeShop("Bán áo");
    expect(signal.aborted).toBe(true);
    await act(async () => { finish({ data: { data: { outcome: "suggestion", industryCode: "furniture", name: "Cũ", reason: "Cũ." } } }); });
    expect(chosen()).toBeUndefined();
    await waitFor(() => expect(screen.getByRole("button", { name: "Gợi ý từ mô tả" })).toBeEnabled());
  });

  it("answers a sample shop on the device", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "Nếp" }));
    expect(chosen()).toBe("furniture");
    expect(post).not.toHaveBeenCalled();
  });

  it("aborts an in-flight intake request when the owner submits the create form (FE-24)", async () => {
    let finishIntake!: (value: object) => void;
    post.mockImplementationOnce(() => new Promise((resolve) => { finishIntake = resolve; }));
    post.mockRejectedValueOnce({ isAxiosError: true, response: { status: 409, data: { error: { code: "SLUG_TAKEN" } } } });
    open();
    describeShop("Bán bàn ghế");
    ask();
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    const intakeSignal = (post.mock.calls[0][2] as { signal: AbortSignal }).signal;

    fireEvent.click(screen.getByRole("radio", { name: /Thời trang/ }));
    fireEvent.change(screen.getByLabelText("Tên cửa hàng"), { target: { value: "Tiệm Mây" } });
    fireEvent.click(screen.getByRole("button", { name: /^Tạo bản nháp/ }));

    expect(intakeSignal.aborted).toBe(true);
    expect(await screen.findByText(/Địa chỉ này đã được sử dụng/)).toBeVisible();
    await act(async () => finishIntake({ data: { data: { outcome: "suggestion", industryCode: "furniture", name: "Nếp", reason: "Đồ gỗ." } } }));
    expect(chosen()).toBe("fashion");
    expect(screen.getByText(/Địa chỉ này đã được sử dụng/)).toBeVisible();
  });
});
