import { configureStore } from "@reduxjs/toolkit";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import StoreStudio from "../../src/pages/StoreStudio/StoreStudio";
import { directions, examples, intake, preferences, refine } from "../../src/pages/StoreStudio/designGuide";
import { storeStudio, type DesignChoice } from "../../src/services/storeStudio";
import type { StorefrontPage } from "../../src/services/storefrontPage";
import { draftOf } from "./studioDraft";

const sample = draftOf();
const choice: DesignChoice = { layout: "hero", palette: "green", headline: "Góc của bạn" };
const shop = { name: sample.name, slug: sample.slug, industryCode: sample.industryCode };
const store = () => configureStore({ reducer: { user: (state = { sessionEpoch: 1 }) => state } });
function open(path: string) {
  vi.spyOn(storeStudio, "read").mockResolvedValue(sample);
  vi.spyOn(storeStudio, "home").mockResolvedValue({ stores: [], industries: [
    { code: "furniture", label: "Nội thất", categories: sample.categories },
    { code: "general", label: "Tổng hợp", categories: [] },
  ] });
  vi.spyOn(storeStudio, "create").mockResolvedValue(sample);
  const save = vi.spyOn(storeStudio, "save").mockResolvedValue();
  render(<Provider store={store()}><MemoryRouter initialEntries={[path]}>
    <Routes><Route path="/studio/:storeId?" element={<StoreStudio />} /></Routes>
  </MemoryRouter></Provider>);
  return save;
}
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
/** The page the studio sends to its frame once the typing pauses. */
const previewedPage = async () => {
  const frame = screen.getByTitle<HTMLIFrameElement>("Trang cửa hàng xem thử");
  const post = vi.spyOn(frame.contentWindow!, "postMessage").mockImplementation(() => undefined);
  post.mockClear();
  await waitFor(() => expect(post).toHaveBeenCalled());
  return (post.mock.lastCall![0] as { page: StorefrontPage }).page;
};
afterEach(() => vi.restoreAllMocks());

describe("Local shop design guide", () => {
  it.each(Object.entries(examples))("offers three distinct choices for %s", (industryCode, text) => {
    const guess = intake(text);
    expect(guess.solution).toBe(industryCode);
    const options = directions({ ...sample, industryCode }, preferences(text));
    expect(new Set(options.map(({ config }) => config.layout)).size).toBe(3);
  });
  it.each([
    ["bán giày và điện thoại", "general"], ["đồng hồ và điện thoại", "electronics"],
    ["tủ quần áo", "furniture"], ["bàn cho căn hộ nhỏ", "furniture"],
    ["phụ kiện", "fashion"], ["phụ kiện điện thoại", "electronics"],
    ["Tôi bán đủ thứ", "general"], ["ao, giay dep", "fashion"], ["tiệm cắt tóc", undefined],
  ])("classifies or asks for clarification for %s", (text, solution) => {
    expect(intake(text).solution).toBe(solution);
  });
  it("applies only known edits, protects locked fields and refuses unavailable actions", () => {
    expect(refine(choice, "Giữ màu xanh biển, dùng danh sách")).toEqual({ ...choice, layout: "list" });
    for (const instruction of ["Đăng luôn đi", "Đổi tiêu đề thành <script>", "sửa giá, nền kem", "bật thanh toán",
      "Đổi tiêu đề thành Giảm giá 90%", "Đừng dùng nền kem"]) {
      expect(refine(choice, instruction)).toBeUndefined();
    }
  });
  it("uses one confirmation to create, explores samples and sends only the accepted config on save", async () => {
    const save = open("/studio");
    await screen.findByLabelText("Mô tả cửa hàng");
    click("Góc Phố");
    expect(screen.getByLabelText("Tên cửa hàng")).toHaveValue("Góc Phố");
    click("Nếp");
    expect(screen.getByLabelText("Tên cửa hàng")).toHaveValue("Nếp");
    expect(screen.getByLabelText("Địa chỉ dự kiến")).toHaveValue("nep");
    expect(storeStudio.create).not.toHaveBeenCalled();
    click("Tạo bản nháp và xem 3 phương án");
    const panel = await screen.findByRole("group", { name: "Ba hướng thiết kế" });
    expect(storeStudio.create).toHaveBeenCalledWith(shop, expect.any(String), expect.any(AbortSignal));
    expect(within(panel).getAllByRole("button")).toHaveLength(3);
    expect(within(panel).getAllByRole("button")[0]).toHaveTextContent("Vừa căn hộ");
    click(/Góc cảm hứng/);
    click("Chọn giúp tôi");
    // The suggestion is shown by the real page, which has examples while the shop is empty.
    expect(screen.getByTitle("Trang cửa hàng xem thử")).toHaveAttribute("src", "/stores/42/preview");
    fill("Chỉnh thêm bằng lời", "Đổi tiêu đề thành Căn hộ đẹp");
    click("Áp dụng thử");
    const shown = await previewedPage();
    expect(shown.home[0]).toMatchObject({ type: "hero", title: "Căn hộ đẹp" });
    click("Xem bản trước");
    expect((await previewedPage()).home[0]).toMatchObject({ title: "Góc của bạn" });
    expect(screen.getByRole("button", { name: "Dùng bản này và lưu nháp" })).toBeDisabled();
    click("Xem phương án");
    click("Hoàn tác");
    expect(save).not.toHaveBeenCalled();
    click("Dùng bản này và lưu nháp");
    await screen.findByText("Đã lưu bản nháp.");
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith("42", {
      expectedVersion: "1",
      config: { ...sample.arrangements.list, palette: "cream", home: [
        { type: "hero", style: "plain", title: "Vừa vặn từng mét vuông" }, sample.arrangements.list.home[1]] },
    }, expect.any(String), expect.any(AbortSignal));
  });
  it("preserves manual work when discarded and blocks outdated choices until reload", async () => {
    const save = open("/studio/42");
    fireEvent.click(await screen.findByRole("button", { name: /^Phần mở đầu/ }));
    fill("Tiêu đề", "Tiêu đề đang sửa");
    click("Gợi ý 3 phương án");
    click("Bỏ đề xuất");
    expect(screen.getByLabelText("Tiêu đề")).toHaveValue("Tiêu đề đang sửa");
    expect(save).not.toHaveBeenCalled();
    save.mockRejectedValueOnce({ isAxiosError: true, response: { data: { error: { code: "STALE_DRAFT" } } } });
    click("Gợi ý 3 phương án");
    click("Dùng bản này và lưu nháp");
    const confirmDialog = screen.getByRole("dialog", { name: "Thay phần đang sửa?" });
    expect(confirmDialog).toBeVisible();
    fireEvent.click(within(confirmDialog).getByRole("button", { name: "Quay lại" }));
    expect(screen.queryByRole("dialog", { name: "Thay phần đang sửa?" })).toBeNull();
    expect(save).not.toHaveBeenCalled();
    click("Bỏ đề xuất");
    expect(screen.getByLabelText("Tiêu đề")).toHaveValue("Tiêu đề đang sửa");
    click("Gợi ý 3 phương án");
    click("Dùng bản này và lưu nháp");
    fireEvent.click(within(screen.getByRole("dialog", { name: "Thay phần đang sửa?" })).getByRole("button", { name: "Dùng phương án" }));
    await screen.findByRole("alert");
    expect(screen.getByRole("button", { name: "Dùng bản này và lưu nháp" })).toBeDisabled();
    click("Tải bản mới nhất");
    expect(await screen.findByLabelText("Tiêu đề")).toHaveValue("Góc của bạn");
    expect(save).toHaveBeenCalledTimes(1);
  });
});
