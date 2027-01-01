import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, type AxiosAdapter } from "axios";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import sharedApi, { customerApi } from "../../src/middlewares/axiosConfig";
import { DraftEditor } from "../../src/pages/StoreStudio/DraftEditor";
import { addable, move, problemsOf, tidy } from "../../src/pages/StoreStudio/pageEditing";
import { storeStudio, type StoreDraft } from "../../src/services/storeStudio";
import { draftOf, pageWith } from "./studioDraft";

type Sent = { method: string; path: string; key: unknown; body: Record<string, unknown> };
const sent: Sent[] = [];
const commands = () => sent.filter(({ method }) => method !== "get");
let draft: StoreDraft;
let answer: (call: Sent) => { status?: number; data?: unknown } | undefined;
const goods = [{ id: "5", name: "Ghế mây" }, { id: "6", name: "Bàn trà" }];
const adapter: AxiosAdapter = async (config) => {
  const params = new URLSearchParams(config.params as Record<string, string>);
  const call: Sent = { method: config.method!, path: config.url!, key: config.headers.get("Idempotency-Key"), body: config.data ? JSON.parse(config.data as string) as Record<string, unknown> : {} };
  sent.push(call);
  const usual = (): { status?: number; data?: unknown } => {
    if (call.path === "/stores/42/category/read") return { data: { EC: 0, DT: [{ id: "3", name: "Ghế", parentId: null }, { id: "4", name: "Ghế gỗ", parentId: "3" }], pagination: { page: 1, limit: 100, totalItems: 2, totalPages: 1 } } };
    if (call.path === "/stores/42/products") {
      const ids = params.getAll("id");
      // The API refuses a question it does not know.
      if ([...params.keys()].some((name) => !["id", "limit", "q"].includes(name))) return { status: 400, data: { error: { code: "INVALID_INPUT" } } };
      const items = goods.filter(({ id, name }) => ids.length ? ids.includes(id) : name.toLowerCase().includes((params.get("q") ?? "").toLowerCase()));
      return { data: { data: { page: 1, limit: 8, totalItems: items.length, items } } };
    }
    if (call.path === "/stores/42/storefront") return { data: { data: draft } };
    // The server keeps what was sent, so the next read shows it.
    if (call.path.endsWith("/draft")) draft = { ...draft, config: call.body.config as StoreDraft["config"] };
    return { data: { data: { storeId: "42", version: "2" } } };
  };
  const { status = 200, data } = answer(call) ?? usual();
  const response = { config, data, status, statusText: "", headers: {} };
  if (status >= 400) throw new AxiosError("Refused", "ERR_BAD_REQUEST", config, undefined, response);
  return response;
};
const refuse = (path: string, status: number, code: string, details?: unknown) => {
  answer = (call) => call.path.endsWith(path) ? { status, data: { error: { code, details } } } : undefined;
};
const open = async (accountId?: string) => {
  const view = render(<MemoryRouter><DraftEditor accountId={accountId} storeId="42" /></MemoryRouter>);
  await screen.findByRole("heading", { level: 1, name: "Nếp" });
  return view;
};
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const click = (name: string | RegExp) => fireEvent.click(button(name));
const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const blocks = () => [...document.querySelectorAll("[data-block] strong")].map(({ textContent }) => textContent);
const confirm = (name: string) => fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name }));

beforeEach(() => {
  sent.length = 0; draft = draftOf(); answer = () => undefined;
  for (const client of [sharedApi, customerApi]) client.defaults.adapter = adapter;
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); sessionStorage.clear(); });

describe("Editing a page", () => {
  it("rejects invalid files before reserving an upload and offers no retry", async () => {
    vi.spyOn(storeStudio, "photos").mockResolvedValue([]);
    const upload = vi.spyOn(storeStudio, "uploadPhoto").mockRejectedValue(new Error());
    await open();
    click(/^Phần mở đầu/);
    fill("Kiểu trình bày", "photo");
    for (const file of [
      new File(["x"], "x.gif", { type: "image/gif" }),
      new File([], "empty.png", { type: "image/png" }),
      new File([new Uint8Array(5 * 1024 * 1024 + 1)], "large.jpg", { type: "image/jpeg" }),
    ]) {
      fireEvent.change(screen.getByLabelText("Chọn tệp ảnh"), { target: { files: [file] } });
      expect(upload).not.toHaveBeenCalled();
      expect(screen.queryByRole("button", { name: "Thử lại" })).toBeNull();
    }
  });

  it("blocks uploading client-side when the shop already has 100 photos", async () => {
    vi.spyOn(storeStudio, "photos").mockResolvedValue(
      Array.from({ length: 100 }, (_, index) => ({ id: String(index + 1), url: `https://example.test/${index + 1}` })),
    );
    const upload = vi.spyOn(storeStudio, "uploadPhoto").mockRejectedValue(new Error());
    await open();
    click(/^Phần mở đầu/);
    fill("Kiểu trình bày", "photo");
    await screen.findByRole("button", { name: "Chọn ảnh 100" });
    fireEvent.change(screen.getByLabelText("Chọn tệp ảnh"), {
      target: { files: [new File(["ok"], "ok.jpg", { type: "image/jpeg" })] },
    });
    expect(upload).not.toHaveBeenCalled();
    expect(await screen.findByRole("alert")).toHaveTextContent(/đủ 100 ảnh/);
    expect(screen.queryByRole("button", { name: "Thử lại" })).toBeNull();
  });

  it.each(["PHOTO_TOO_LARGE", "INVALID_PHOTO", "PHOTO_LIMIT"])(
    "offers no retry button when the server permanently refuses an upload with %s",
    async (code) => {
      vi.spyOn(storeStudio, "photos").mockResolvedValue([]);
      vi.spyOn(storeStudio, "uploadPhoto").mockRejectedValue(new AxiosError(code, "ERR_BAD_REQUEST", undefined, undefined,
        { status: 400, data: { error: { code } } } as NonNullable<AxiosError["response"]>));
      await open();
      click(/^Phần mở đầu/);
      fill("Kiểu trình bày", "photo");
      fireEvent.change(screen.getByLabelText("Chọn tệp ảnh"), {
        target: { files: [new File(["ok"], "ok.jpg", { type: "image/jpeg" })] },
      });
      expect(await screen.findByRole("alert")).toBeVisible();
      expect(screen.queryByRole("button", { name: "Thử lại" })).toBeNull();
    },
  );

  it("drops hidden hero photo and invalid alt text when switching hero style from photo to plain", async () => {
    vi.spyOn(storeStudio, "photos").mockResolvedValue([{ id: "11", url: "https://example.test/11" }]);
    await open();
    click(/^Phần mở đầu/);
    fill("Kiểu trình bày", "photo");
    fireEvent.click(await screen.findByRole("button", { name: "Chọn ảnh 1" }));
    fill("Mô tả ảnh", "<lỗi>");
    fill("Kiểu trình bày", "plain");

    fireEvent.change(screen.getByLabelText("Thêm khối"), { target: { value: "story" } });
    fill("Nội dung", "Chuyện ở xưởng");
    click("Xóa ảnh 1");
    click("Xác nhận xóa ảnh 1");
    await waitFor(() => expect(screen.queryByRole("button", { name: "Xóa ảnh 1" })).toBeNull());

    click("Lưu bản nháp");
    expect(await screen.findByText("Đã lưu bản nháp.")).toBeVisible();
    expect(draft.config.home[0]).not.toHaveProperty("imageAssetId");
    expect(draft.config.home[0]).not.toHaveProperty("imageAlt");

    const stalePlain = pageWith([{ type: "hero", style: "plain", title: "Nếp", imageAssetId: "11", imageAlt: "<bad>" } as never]);
    expect(problemsOf(stalePlain)).toEqual([]);
    expect(tidy(stalePlain).home[0]).not.toHaveProperty("imageAssetId");
    expect(tidy(stalePlain).home[0]).not.toHaveProperty("imageAlt");
  });

  it("sends one delete on double-click and holds draft saving while a photo upload is pending (FE-22)", async () => {
    const photo = { id: "12", url: "https://example.test/12" };
    let finishDelete!: () => void;
    let finishUpload!: (value: typeof photo) => void;
    vi.spyOn(storeStudio, "photos").mockResolvedValue([photo]);
    const del = vi.spyOn(storeStudio, "deletePhoto").mockImplementation(() => new Promise<void>((resolve) => { finishDelete = resolve; }));
    vi.spyOn(storeStudio, "uploadPhoto").mockImplementation(() => new Promise((resolve) => { finishUpload = resolve; }));

    await open();
    click(/^Phần mở đầu/);
    fill("Kiểu trình bày", "photo");
    await screen.findByRole("button", { name: "Xóa ảnh 1" });
    click("Xóa ảnh 1");
    const yes = button("Xác nhận xóa ảnh 1");
    act(() => { fireEvent.click(yes); fireEvent.click(yes); });
    expect(del).toHaveBeenCalledTimes(1);
    await act(async () => finishDelete());

    fill("Tiêu đề", "Đang tải ảnh");
    fireEvent.change(screen.getByLabelText("Chọn tệp ảnh"), {
      target: { files: [new File(["a"], "a.jpg", { type: "image/jpeg" })] },
    });
    expect(button("Lưu bản nháp")).toBeDisabled();
    await act(async () => finishUpload({ id: "13", url: "https://example.test/13" }));
    await waitFor(() => expect(button("Lưu bản nháp")).toBeEnabled());
  });

  it("treats jsonb key order differences as unchanged after reverting an edit (FE-23)", async () => {
    draft = draftOf({
      config: {
        schemaVersion: 2,
        palette: "cream",
        fontPair: "clean",
        home: [{ title: "Góc của bạn", style: "plain", type: "hero" } as unknown as StoreDraft["config"]["home"][0]],
        listing: { facets: ["widthCm"], layout: "square" },
        detail: { layout: "galleryFirst" },
      },
    });
    await open();
    click(/^Phần mở đầu/);
    fill("Tiêu đề", "Tạm đổi");
    expect(button("Lưu bản nháp")).toBeEnabled();
    expect(button("Mở bán")).toBeDisabled();
    fill("Tiêu đề", "Góc của bạn");
    expect(button("Đã lưu")).toBeDisabled();
    expect(button("Mở bán")).toBeEnabled();
  });

  it("shows a network error with retry instead of 'not on sale' in ProductPicker and maps server problems to facets/compare (FE-24)", async () => {
    draft = draftOf({
      kinds: [{ code: "chair", label: "Ghế" }],
      config: pageWith([
        { type: "compare", title: "So sánh", productKind: "chair" },
        { type: "products", title: "Chọn", source: "picked", productIds: ["5"] },
      ]),
    });
    answer = ({ path }) => path === "/stores/42/products" ? { status: 503, data: {} } : undefined;
    await open();
    click(/^Sản phẩm/);
    expect(await screen.findByText("Chưa tải được tên sản phẩm")).toBeVisible();
    expect(screen.queryByText("Sản phẩm không còn bán")).toBeNull();
    expect(screen.getByText(/Chưa tải được tên sản phẩm đã chọn/)).toHaveAttribute("role", "alert");

    answer = () => undefined;
    click(/^So sánh/); fill("Tiêu đề", "So sánh ghế");
    refuse("/draft", 400, "INVALID_INPUT", [
      { path: ["config", "home", 0, "productKind"], code: "not_in_shop" },
      { path: ["config", "listing", "facets"], code: "invalid" },
    ]);
    click("Lưu bản nháp");
    await waitFor(() => expect(screen.getByLabelText("Loại hàng")).toHaveAccessibleDescription("Mục này không còn trong cửa hàng. Hãy chọn lại."));
    expect(screen.getByRole("group", { name: "Bộ lọc" })).toHaveAccessibleDescription("Nội dung này chưa hợp lệ.");
  });

  it("keeps focus through upload and retry, reuses a photo in a story and removes only that copy", async () => {
    const photo = { id: "12", url: "https://example.test/chair" };
    vi.spyOn(storeStudio, "photos").mockResolvedValue([photo]);
    const upload = vi.spyOn(storeStudio, "uploadPhoto").mockRejectedValueOnce(new Error()).mockResolvedValue(photo);
    await open();
    click(/^Phần mở đầu/);
    fireEvent.change(screen.getByLabelText("Kiểu trình bày"), { target: { value: "photo" } });
    const pick = button("Tải ảnh lên");
    pick.focus();
    fireEvent.change(screen.getByLabelText("Chọn tệp ảnh"), { target: { files: [new File(["a"], "a.jpg", { type: "image/jpeg" })] } });
    expect(pick).toHaveFocus();
    expect(screen.getByText(/Đang tải ảnh lên/)).toBeInTheDocument();
    const retry = await screen.findByRole("button", { name: "Thử lại" });
    retry.focus();
    fireEvent.click(retry);
    expect(retry).toHaveFocus();
    await screen.findByLabelText("Mô tả ảnh");
    expect(upload.mock.calls[0][2]).toBe(upload.mock.calls[1][2]);
    const frame = screen.getByTitle<HTMLIFrameElement>("Trang cửa hàng xem thử").contentWindow!;
    const post = vi.spyOn(frame, "postMessage").mockImplementation(() => undefined);
    fill("Mô tả ảnh", "Ghế gỗ");
    await waitFor(() => expect(post).toHaveBeenCalledWith(expect.objectContaining({
      page: expect.objectContaining({ images: { "12": photo.url }, home: expect.arrayContaining([expect.objectContaining({ imageAlt: "Ghế gỗ" })]) }),
    }), window.location.origin));
    fireEvent.change(screen.getByLabelText("Thêm khối"), { target: { value: "story" } });
    fill("Nội dung", "Chuyện ở xưởng");
    fireEvent.click(await screen.findByRole("button", { name: "Chọn ảnh 1" }));
    fill("Mô tả ảnh", "Ở xưởng");
    click("Bỏ ảnh");
    expect(screen.queryByLabelText("Mô tả ảnh")).toBeNull();
    click("Lưu bản nháp");
    await waitFor(() => expect(draft.config.home[0]).toMatchObject({ imageAssetId: "12", imageAlt: "Ghế gỗ" }));
    expect(draft.config.home[2]).not.toHaveProperty("imageAssetId");
  });

  it("protects local selections across blocks, confirms removal inline and returns focus", async () => {
    const photos = ["11", "12"].map(id => ({ id, url: "https://example.test/" + id }));
    vi.spyOn(storeStudio, "photos").mockResolvedValue(photos);
    await open();
    click(/^Phần mở đầu/);
    fill("Kiểu trình bày", "photo");
    fireEvent.click(await screen.findByRole("button", { name: "Chọn ảnh 1" }));
    fill("Thêm khối", "story");
    click("Xóa ảnh 1");
    expect(screen.getByText(/bỏ ảnh khỏi khối.*trước/i)).toBeVisible();
    click("Xóa ảnh 2");
    click("Giữ ảnh");
    expect(commands()).toEqual([]);
    click("Xóa ảnh 2");
    const yes = button("Xác nhận xóa ảnh 2");
    yes.focus();
    fireEvent.click(yes);
    await waitFor(() => expect(screen.queryByRole("button", { name: "Xóa ảnh 2" })).toBeNull());
    expect(commands()).toMatchObject([{ method: "delete", path: "/stores/42/storefront/assets/12" }]);
    expect(button("Tải ảnh lên")).toHaveFocus();
    expect(button("Chọn ảnh 1")).toBeVisible();
  });

  it("makes the old upload key unusable after deletion and prompts for a new file", async () => {
    vi.spyOn(storeStudio, "uploadPhoto").mockRejectedValue(new AxiosError("Deleted", "ERR_BAD_REQUEST", undefined, undefined,
      { status: 409, data: { error: { code: "PHOTO_DELETED" } } } as NonNullable<AxiosError["response"]>));
    await open();
    fill("Thêm khối", "story");
    fireEvent.change(screen.getByLabelText("Chọn tệp ảnh"), { target: { files: [new File(["a"], "a.jpg", { type: "image/jpeg" })] } });
    expect(await screen.findByText(/đã bị xóa.*chọn lại tệp/)).toHaveAttribute("role", "alert");
    expect(screen.queryByRole("button", { name: "Thử lại" })).toBeNull();
  });

  it("explains why saved photos cannot be deleted", async () => {
    vi.spyOn(storeStudio, "photos").mockResolvedValue([{ id: "12", url: "https://example.test/12" }]);
    refuse("/assets/12", 409, "PHOTO_IN_USE");
    await open();
    fill("Thêm khối", "story");
    fireEvent.click(await screen.findByRole("button", { name: "Xóa ảnh 1" }));
    click("Xác nhận xóa ảnh 1");
    expect(await screen.findByText(/bản đã lưu.*khôi phục/)).toHaveAttribute("role", "alert");
    expect(button("Chọn ảnh 1")).toBeVisible();
  });

  it.each(["move", "remove previous", "remove current"])("keeps a pending upload with its story or in the shared list on %s", async action => {
    draft = draftOf({ config: pageWith(["Một", "Hai", "Ba"].map(title => ({ type: "story", title, text: "Nhà" }))) });
    const photo = { id: "27", url: "https://example.test/27" };
    let finish!: (value: typeof photo) => void;
    vi.spyOn(storeStudio, "photos").mockResolvedValue([]);
    vi.spyOn(storeStudio, "uploadPhoto").mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    await open();
    click(/Giới thiệu Hai/);
    fireEvent.change(screen.getByLabelText("Chọn tệp ảnh"), { target: { files: [new File(["a"], "a.jpg", { type: "image/jpeg" })] } });
    if (action === "move") fireEvent.click(screen.getAllByRole("button", { name: "Đưa Giới thiệu lên" })[1]);
    else fireEvent.click(screen.getAllByRole("button", { name: "Bỏ Giới thiệu" })[action === "remove previous" ? 0 : 1]);
    if (action === "remove current") click(/Giới thiệu Ba/);
    await act(async () => finish(photo));
    expect(button("Chọn ảnh 1")).toHaveAttribute("aria-pressed", action === "remove current" ? "false" : "true");
    click("Lưu bản nháp");
    await screen.findByText("Đã lưu bản nháp.");
    const chosen = draft.config.home.filter(block => "imageAssetId" in block);
    expect(chosen).toEqual(action === "remove current" ? [] : [{ type: "story", title: "Hai", text: "Nhà", imageAssetId: "27" }]);
  });

  it("sends one multipart file and shows the shop limit in Vietnamese", async () => {
    const file = new File(["a"], "test.png", { type: "image/png" });
    let body: unknown;
    customerApi.defaults.adapter = async config => {
      body = config.data;
      expect(config.url).toBe("/stores/42/storefront/assets");
      expect(config.headers.get("Idempotency-Key")).toBe("same");
      return { config, status: 201, statusText: "", headers: {}, data: { data: { id: "3", url: "https://example.test/3" } } };
    };
    await storeStudio.uploadPhoto("42", file, "same", new AbortController().signal);
    expect(body).toBeInstanceOf(FormData);
    expect((body as FormData).get("image")).toEqual(file);
    customerApi.defaults.adapter = adapter;
    await open();
    click(/^Phần mở đầu/);
    fill("Kiểu trình bày", "photo");
    vi.spyOn(storeStudio, "uploadPhoto").mockRejectedValue(new AxiosError("Limit", "ERR_BAD_REQUEST", undefined, undefined,
      { status: 409, data: { error: { code: "PHOTO_LIMIT" } } } as NonNullable<AxiosError["response"]>));
    fireEvent.change(screen.getByLabelText("Chọn tệp ảnh"), { target: { files: [file] } });
    expect(await screen.findByText(/đã đủ 100 ảnh.*[Xx]óa ảnh không dùng/)).toHaveAttribute("role", "alert");
  });

  it("changes, moves, adds and removes blocks, then saves the page as one command", async () => {
    await open();
    expect(blocks()).toEqual(["Phần mở đầu", "Sản phẩm"]);
    expect(button("Đã lưu")).toBeDisabled();
    click(/^Phần mở đầu/);
    fill("Tiêu đề", " Ghế cho căn nhỏ ");
    fireEvent.change(screen.getByLabelText("Thêm khối"), { target: { value: "search" } });
    expect(blocks()).toEqual(["Phần mở đầu", "Sản phẩm", "Ô tìm kiếm"]);
    click("Đưa Ô tìm kiếm lên");
    expect(blocks()).toEqual(["Phần mở đầu", "Ô tìm kiếm", "Sản phẩm"]);
    expect(document.activeElement).toHaveTextContent("Ô tìm kiếm");
    expect(screen.getByText("Ô tìm kiếm ở vị trí 2 trên 3.")).toBeInTheDocument();
    click("Bỏ Sản phẩm");
    fill("Màu chủ đạo", "blue"); fill("Kiểu chữ", "book"); fill("Thẻ sản phẩm", "rows"); fill("Trang chi tiết", "specsFirst"); fill("Thêm bộ lọc", "room");
    click("Đưa Phòng lên trước");
    click("Lưu bản nháp");
    expect(await screen.findByText("Đã lưu bản nháp.")).toBeVisible();
    expect(commands()).toMatchObject([{ method: "put", path: "/stores/42/storefront/draft", key: expect.any(String), body: { expectedVersion: "1",
      config: { schemaVersion: 2, palette: "blue", fontPair: "book", home: [{ type: "hero", style: "plain", title: "Ghế cho căn nhỏ" }, { type: "search", title: "Bạn cần tìm gì?" }],
        listing: { layout: "rows", facets: ["room", "widthCm"] }, detail: { layout: "specsFirst" } } } }]);
    expect(button("Đã lưu")).toBeDisabled();
  });

  it("asks for what a block still needs before it sends anything", async () => {
    await open();
    click(/^Phần mở đầu/); fill("Tiêu đề", " ");
    click(/^Sản phẩm/); fill("Lấy sản phẩm từ", "category");
    click("Lưu bản nháp");
    expect(screen.getByText("Còn 2 chỗ cần sửa trước khi lưu.")).toHaveAttribute("role", "alert");
    expect(screen.getByLabelText("Tiêu đề")).toHaveAccessibleDescription("Hãy điền nội dung.");
    expect(commands()).toEqual([]);
    fill("Tiêu đề", "Nếp");
    click(/^Sản phẩm/);
    await screen.findByRole("option", { name: "Ghế › Ghế gỗ" });
    fill("Nhóm hàng", "4");
    click("Lưu bản nháp");
    await screen.findByText("Đã lưu bản nháp.");
    expect(commands()[0].body.config).toMatchObject({ home: [{ title: "Nếp" }, { source: "category", categoryId: "4", limit: 8 }] });
  });

  it("picks products by name in the order they were chosen", async () => {
    await open();
    click(/^Sản phẩm/); fill("Lấy sản phẩm từ", "picked");
    await screen.findByRole("button", { name: "+ Ghế mây" });
    fill("Tìm sản phẩm", "trà");
    await waitFor(() => expect(screen.queryByRole("button", { name: "+ Ghế mây" })).toBeNull());
    fireEvent.click(await screen.findByRole("button", { name: "+ Bàn trà" }));
    fill("Tìm sản phẩm", "mây");
    fireEvent.click(await screen.findByRole("button", { name: "+ Ghế mây" }));
    click("Đưa Ghế mây lên trước");
    click("Lưu bản nháp");
    await screen.findByText("Đã lưu bản nháp.");
    expect(commands()[0].body.config).toMatchObject({ home: [{}, { source: "picked", productIds: ["5", "6"] }] });
  });

  it("asks a general shop for the group of a finder, and offers what is sold there", async () => {
    draft = draftOf({ industryCode: "general", fields: [{ code: "size", label: "Cỡ" }, { code: "ramGb", label: "RAM" }] });
    answer = ({ path }) => path === "/stores/42/catalog/filters" ? { data: { data: { categories: [], minPrice: null, maxPrice: null,
      filters: [{ code: "ramGb", label: "RAM", how: "match", values: [{ code: "8", label: "8 GB" }] }] } } } : undefined;
    await open();
    fireEvent.change(screen.getByLabelText("Thêm khối"), { target: { value: "finder" } });
    click("Lưu bản nháp");
    expect(screen.getByLabelText("Nhóm hàng")).toHaveAccessibleDescription("Hãy chọn một nhóm hàng.");
    await screen.findByRole("option", { name: "Ghế" });
    fill("Nhóm hàng", "3");
    // The first field was a guess. Nothing in this group has it.
    await waitFor(() => expect(screen.getByLabelText("Khách tìm theo")).toHaveAccessibleDescription(/chưa có thông tin này/));
    fill("Khách tìm theo", "ramGb");
    expect(screen.queryByText(/chưa có thông tin này/)).toBeNull();
    click("Lưu bản nháp");
    await screen.findByText("Đã lưu bản nháp.");
    expect(commands()[0].body.config).toMatchObject({ home: [{}, {}, { type: "finder", field: "ramGb", categoryId: "3" }] });
  });

  it("shows at the field what the server did not accept", async () => {
    draft = draftOf({ config: pageWith([{ type: "search", title: "Tìm" }, { type: "products", title: "Chọn", source: "category", categoryId: "3", limit: 4 }]) });
    await open();
    click(/^Ô tìm kiếm/); fill("Tiêu đề", "Tìm đồ");
    refuse("/draft", 400, "INVALID_INPUT", [{ path: ["config", "home", 1, "categoryId"], code: "not_in_shop" }]);
    click("Lưu bản nháp");
    await waitFor(() => expect(screen.getByLabelText("Nhóm hàng")).toHaveAccessibleDescription("Mục này không còn trong cửa hàng. Hãy chọn lại."));
    expect(button(/^Sản phẩm Cần sửa/)).toHaveAttribute("aria-expanded", "true");
  });

  it("keeps the rules of the page format", () => {
    const { home } = draft.config;
    expect(addable(draft.config, draft)).toEqual(["search", "categories", "products", "finder", "story", "pickup"]);
    expect(addable(draft.config, { ...draft, fields: [] })).not.toContain("finder");
    expect(addable(draft.config, { ...draft, kinds: [{ code: "phone", label: "Điện thoại" }] })).toContain("compare");
    expect(addable(pageWith([{ type: "pickup", title: "Điểm nhận" }]), draft)).not.toContain("pickup");
    expect(addable({ ...draft.config, home: Array(8).fill(home[1]) }, draft)).toEqual([]);
    expect(move(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
    expect(move(["a", "b"], 0, -1)).toEqual(["a", "b"]);
    const story = { type: "story", title: "Về", text: "<b>" } as const;
    expect(problemsOf(pageWith([story]))).toEqual([{ path: ["home", 0, "text"], message: "Không dùng dấu < hoặc >." }]);
    expect(tidy(pageWith([{ type: "hero", style: "plain", title: " Nếp ", text: " " }])).home).toEqual([{ type: "hero", style: "plain", title: "Nếp" }]);
  });
});

describe("Edits that are not saved", () => {
  const edit = async () => { click(/^Phần mở đầu/); fill("Tiêu đề", "Đang sửa"); };
  const title = () => { if (!screen.queryByLabelText("Tiêu đề")) click(/^Phần mở đầu/); return screen.getByLabelText("Tiêu đề"); };

  it("are there again after a reload, for the same account only", async () => {
    const first = await open("9"); await edit(); first.unmount();
    const other = await open("10");
    expect(title()).toHaveValue("Góc của bạn");
    other.unmount();
    await open("9");
    expect(title()).toHaveValue("Đang sửa");
    expect(screen.getByText("Đã giữ lại phần bạn sửa mà chưa lưu.")).toBeVisible();
    click("Lưu bản nháp"); await screen.findByText("Đã lưu bản nháp.");
    await waitFor(() => expect(Object.keys(sessionStorage)).toEqual([]));
  });

  it("wait for a decision when another tab has saved first", async () => {
    await open("9"); await edit();
    refuse("/draft", 409, "STALE_DRAFT");
    click("Lưu bản nháp");
    expect(await screen.findByRole("alert")).toHaveTextContent("đã thay đổi");
    expect(title()).toHaveValue("Đang sửa");
    expect(screen.queryByRole("button", { name: "Lưu bản nháp" })).toBeNull();
    draft = draftOf({ version: "2", config: pageWith([{ type: "hero", style: "plain", title: "Từ tab kia" }]) });
    answer = () => undefined;
    click("Giữ nội dung của tôi");
    fireEvent.click(await screen.findByRole("button", { name: "Lưu bản nháp" }));
    await screen.findByText("Đã lưu bản nháp.");
    expect(commands().at(-1)!.body).toMatchObject({ expectedVersion: "2", config: { home: [{ title: "Đang sửa" }, {}] } });
  });

  it("reports keepMine network failures as role=alert instead of a green status message (FE-22)", async () => {
    await open("9"); await edit();
    refuse("/draft", 409, "STALE_DRAFT");
    click("Lưu bản nháp");
    await screen.findByRole("alert");
    refuse("/storefront", 503, "SERVICE_UNAVAILABLE");
    click("Giữ nội dung của tôi");
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/Không thể kết nối/));
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("are dropped only when the person takes the newest page", async () => {
    const first = await open("9"); await edit(); first.unmount();
    draft = draftOf({ version: "2", config: pageWith([{ type: "hero", style: "plain", title: "Từ tab kia" }]) });
    await open("9");
    expect(screen.getByRole("alert")).toHaveTextContent("đã thay đổi");
    expect(title()).toHaveValue("Đang sửa");
    click("Tải bản mới nhất");
    await waitFor(() => expect(title()).toHaveValue("Từ tab kia"));
    expect(Object.keys(sessionStorage)).toEqual([]);
  });
});

describe("Opening a shop", () => {
  it("lists what is missing and leads to the place where it is done", async () => {
    draft = draftOf({ todo: [{ code: "PICKUP_BRANCH", path: [] }, { code: "STOCKED_PRODUCT", path: [] }, { code: "MISSING_REFERENCE", path: ["home", 1, "categoryId"] }] });
    vi.spyOn(storeStudio, "enter").mockResolvedValue("/stores/42/admin");
    const visit = vi.spyOn(storeStudio, "visit").mockImplementation(() => undefined);
    await open();
    expect(button("Mở bán")).toBeDisabled();
    click("Mở chi nhánh");
    await waitFor(() => expect(visit).toHaveBeenCalledWith("/stores/42/admin?tab=branch-manager"));
    click("Sửa khối này");
    expect(button(/^Sản phẩm/)).toHaveAttribute("aria-expanded", "true");
  });

  it("deduplicates PublishPanel navigation clicks and aborts on unmount (FE-24)", async () => {
    draft = draftOf({ todo: [{ code: "PICKUP_BRANCH", path: [] }] });
    let finishEnter!: (path: string) => void;
    let capturedSignal!: AbortSignal;
    const enter = vi.spyOn(storeStudio, "enter").mockImplementation((_shop, signal) => {
      capturedSignal = signal;
      return new Promise<string>((resolve) => { finishEnter = resolve; });
    });
    const visit = vi.spyOn(storeStudio, "visit").mockImplementation(() => undefined);
    const view = await open();
    const go = button("Mở chi nhánh");
    act(() => { fireEvent.click(go); fireEvent.click(go); });
    expect(enter).toHaveBeenCalledTimes(1);
    view.unmount();
    expect(capturedSignal.aborted).toBe(true);
    await act(async () => finishEnter("/stores/42/admin"));
    expect(visit).not.toHaveBeenCalled();
  });

  it("publishes the saved draft after a confirmation, with the same key when it has to try again", async () => {
    await open();
    click("Mở bán");
    expect(screen.getByRole("dialog")).toHaveTextContent("/s/nep");
    expect(commands()).toEqual([]);
    refuse("/publish", 503, "SERVICE_UNAVAILABLE");
    confirm("Mở bán");
    expect(await screen.findByRole("alert")).toHaveTextContent("Không thể kết nối");
    answer = () => undefined; draft = draftOf({ version: "2", liveRevisionId: "123" });
    click("Mở bán"); confirm("Mở bán");
    expect(await screen.findByText(/Đã mở bán/)).toBeVisible();
    expect(screen.getByRole("link", { name: "/s/nep" })).toHaveAttribute("href", "/s/nep");
    const [first, second] = commands();
    expect(second).toEqual(first);
    expect(first).toMatchObject({ method: "post", path: "/stores/42/storefront/publish", body: { expectedVersion: "1", revisionId: "123" } });
    expect(button("Mở bán bản mới")).toBeDisabled();
  });

  it("asks to save first, because customers get the saved page", async () => {
    await open();
    click(/^Phần mở đầu/); fill("Tiêu đề", "Mới");
    expect(button("Mở bán")).toBeDisabled();
    expect(screen.getByText("Lưu bản nháp trước khi mở bán.")).toBeVisible();
  });

  it("shows the reasons that appeared since the page was read", async () => {
    await open();
    refuse("/publish", 409, "NOT_READY", [{ code: "STOCKED_PRODUCT", path: [] }]);
    click("Mở bán"); confirm("Mở bán");
    expect(await screen.findByText(/Cần ít nhất một sản phẩm đang bán/)).toBeVisible();
  });

  it("stops selling after a confirmation and keeps the edits", async () => {
    draft = draftOf({ liveRevisionId: "123" });
    await open("9");
    click(/^Phần mở đầu/); fill("Tiêu đề", "Đang sửa");
    click("Ngừng bán");
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Để sau" }));
    expect(commands()).toEqual([]);
    draft = draftOf({ version: "2" });
    click("Ngừng bán"); confirm("Ngừng bán");
    expect(await screen.findByText("Đã ngừng bán.")).toBeVisible();
    expect(commands()).toMatchObject([{ path: "/stores/42/storefront/unpublish", body: { expectedVersion: "1" } }]);
    expect(screen.getByLabelText("Tiêu đề")).toHaveValue("Đang sửa");
  });

  it("shows an old page and brings it back as a draft", async () => {
    const history = [{ revisionId: "124", source: "manual", createdAt: "2026-12-25T09:00:00.000Z" }, { revisionId: "123", source: "initial", createdAt: "2026-12-25T08:00:00.000Z" }];
    draft = draftOf({ draftRevisionId: "124", history });
    await open();
    fireEvent.click(screen.getAllByRole("button", { name: "Xem", hidden: true })[1]);
    expect(screen.getByTitle("Trang cửa hàng xem thử")).toHaveAttribute("src", "/stores/42/preview?revision=123");
    fireEvent.click(screen.getByRole("button", { name: "Dùng lại", hidden: true })); confirm("Dùng lại");
    expect(await screen.findByText("Đã đưa bản cũ vào bản nháp.")).toBeVisible();
    expect(commands()).toMatchObject([{ path: "/stores/42/storefront/restore", body: { expectedVersion: "1", revisionId: "123" } }]);
    expect(screen.getByTitle("Trang cửa hàng xem thử")).toHaveAttribute("src", "/stores/42/preview");
  });

  it("leaves the page of happyshop as it is", async () => {
    draft = draftOf({ slug: "happyshop" });
    await open();
    expect(screen.getByText(/HappyShop dùng trang riêng/)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Mở bán" })).toBeNull();
  });
});

describe("The preview frame", () => {
  it("sends the edited page to its own frame only, without blocks that still miss their goods", async () => {
    await open();
    const { contentWindow } = screen.getByTitle<HTMLIFrameElement>("Trang cửa hàng xem thử");
    const post = vi.spyOn(contentWindow!, "postMessage").mockImplementation(() => undefined);
    const ready = (init: MessageEventInit) => act(() => { window.dispatchEvent(new MessageEvent("message", { data: { type: "preview:ready" }, ...init })); });
    ready({ origin: "https://evil.test", source: contentWindow }); ready({ origin: window.location.origin, source: window });
    expect(post).not.toHaveBeenCalled();
    ready({ origin: window.location.origin, source: contentWindow });
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenLastCalledWith({ type: "preview:page", page: draft.config }, window.location.origin);
    click(/^Sản phẩm/); fill("Lấy sản phẩm từ", "category");
    await waitFor(() => expect(post).toHaveBeenLastCalledWith({ type: "preview:page", page: { ...draft.config, home: [draft.config.home[0]] } }, window.location.origin));
  });

  it("merges newly uploaded photos with existing page.images instead of replacing them", async () => {
    draft = draftOf({
      config: pageWith(
        [{ type: "hero", style: "photo", title: "Nếp", imageAssetId: "11" }, { type: "story", title: "Xưởng", text: "Gỗ thật" }],
        { images: { "11": "https://example.test/11" } },
      ),
    });
    vi.spyOn(storeStudio, "photos").mockRejectedValue(new Error("offline"));
    vi.spyOn(storeStudio, "uploadPhoto").mockResolvedValue({ id: "12", url: "https://example.test/12" });
    await open();
    const { contentWindow } = screen.getByTitle<HTMLIFrameElement>("Trang cửa hàng xem thử");
    const post = vi.spyOn(contentWindow!, "postMessage").mockImplementation(() => undefined);
    click(/^Giới thiệu/);
    fireEvent.change(screen.getByLabelText("Chọn tệp ảnh"), {
      target: { files: [new File(["a"], "a.jpg", { type: "image/jpeg" })] },
    });
    await waitFor(() => expect(post).toHaveBeenCalledWith(expect.objectContaining({
      type: "preview:page",
      page: expect.objectContaining({
        images: { "11": "https://example.test/11", "12": "https://example.test/12" },
      }),
    }), window.location.origin));
  });

  it("ignores zero-width ResizeObserver notifications so iframe height never becomes Infinity%", async () => {
    const OriginalResizeObserver = globalThis.ResizeObserver;
    const callbacks: ResizeObserverCallback[] = [];
    class CapturingResizeObserver implements ResizeObserver {
      constructor(callback: ResizeObserverCallback) { callbacks.push(callback); }
      disconnect() {}
      observe() {}
      unobserve() {}
    }
    globalThis.ResizeObserver = CapturingResizeObserver;
    try {
      await open();
      act(() => {
        for (const callback of callbacks) {
          callback([{ contentRect: { width: 0 } } as unknown as ResizeObserverEntry], {} as ResizeObserver);
        }
      });
      const iframe = screen.getByTitle<HTMLIFrameElement>("Trang cửa hàng xem thử");
      expect(iframe.style.height).not.toBe("Infinity%");
      expect(iframe.style.height).toBe("100%");
    } finally {
      globalThis.ResizeObserver = OriginalResizeObserver;
    }
  });
});
