import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, type AxiosAdapter } from "axios";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => vi.stubEnv("VITE_STORE_ASSISTANT_ENABLED", "true"));
import sharedApi, { customerApi } from "../../src/middlewares/axiosConfig";
import { DraftEditor, type Start } from "../../src/pages/StoreStudio/DraftEditor";
import type { DesignCandidate, DesignSession, StoreDraft } from "../../src/services/storeStudio";
import { draftOf, pageWith } from "./studioDraft";

type Sent = { method: string; path: string; key: unknown; body: Record<string, unknown> };
type Answer = { status?: number; data?: unknown } | undefined;
const sent: Sent[] = [];
const commands = () => sent.filter(({ method }) => method !== "get");
const root = "/stores/42/design-sessions";
let draft: StoreDraft;
let session: DesignSession | null;
let answer: (call: Sent) => Answer;

const candidate = (id: string, title: string, change: Partial<DesignCandidate> = {}): DesignCandidate => ({
  candidateId: id, runId: "31", parentId: null, title, recommended: false, reason: `Vì ${title}.`, tradeoff: null, changed: [],
  config: pageWith([{ type: "hero", style: "plain", title }]), ...change });
const three = [candidate("1", "Vừa căn hộ", { recommended: true, tradeoff: "Phải khai số đo." }), candidate("2", "Theo phòng"), candidate("3", "Ảnh lớn")];
const sessionOf = (change: Partial<DesignSession> = {}): DesignSession => ({
  sessionId: "9", status: "open", baseVersion: "1", expiresAt: "2027-01-01T00:00:00.000Z", runsLeft: 9, candidates: three,
  run: { runId: "31", kind: "options", status: "succeeded", errorCode: null, question: null }, ...change });
const working = (change: Partial<DesignSession> = {}) =>
  sessionOf({ candidates: [], run: { runId: "31", kind: "options", status: "queued", errorCode: null, question: null }, ...change });

const adapter: AxiosAdapter = async (config) => {
  const call: Sent = { method: config.method!, path: config.url!, key: config.headers.get("Idempotency-Key"), body: config.data ? JSON.parse(config.data as string) as Record<string, unknown> : {} };
  sent.push(call);
  const usual = (): Answer => {
    if (call.path === "/stores/42/storefront") return { data: { data: draft } };
    if (call.path === root && call.method === "get") return { data: { data: session } };
    if (call.path === root) { session = working(); return { status: 202, data: { data: { sessionId: "9", runId: "31" } } }; }
    if (call.path === `${root}/9/runs`) return { status: 202, data: { data: { sessionId: "9", runId: "32" } } };
    if (call.path.endsWith("/cancel")) session = { ...session!, run: { ...session!.run!, status: "cancelled" } };
    if (call.path.endsWith("/apply")) {
      draft = { ...draft, version: "2", config: three.find(({ candidateId }) => candidateId === call.body.candidateId)!.config };
      return { data: { data: { storeId: "42", draftRevisionId: "124", version: "2" } } };
    }
    if (call.path.startsWith(`${root}/9`)) return { data: { data: session } };
    return { data: { EC: 0, DT: [], pagination: { page: 1, limit: 100, totalItems: 0, totalPages: 0 } } };
  };
  const { status = 200, data } = answer(call) ?? usual()!;
  const response = { config, data, status, statusText: "", headers: {} };
  if (status === 0) throw new AxiosError("Network Error", "ERR_NETWORK", config);
  if (status >= 400) throw new AxiosError("Refused", "ERR_BAD_REQUEST", config, undefined, response);
  return response;
};
const refuse = (path: string, status: number, code: string) => { answer = (call) => call.path.endsWith(path) && call.method === "post" ? { status, data: { error: { code } } } : undefined; };
const open = async (start?: Start) => {
  render(<MemoryRouter><DraftEditor start={start} storeId="42" /></MemoryRouter>);
  await screen.findByRole("heading", { level: 1, name: "Nếp" });
};
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const click = (name: string | RegExp) => fireEvent.click(button(name));
const fill = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
// The studio waits about a second before it asks again, as long as findBy waits on its own.
const options = () => screen.findByRole("group", { name: "Các phương án" }, { timeout: 5_000 });
const looks = () => sent.filter(({ method, path }) => method === "get" && path === `${root}/9`).length;
/** The page the studio sends to its frame. */
const shown = async () => {
  const post = vi.spyOn(screen.getByTitle<HTMLIFrameElement>("Trang cửa hàng xem thử").contentWindow!, "postMessage").mockImplementation(() => undefined);
  post.mockClear();
  await waitFor(() => expect(post).toHaveBeenCalled());
  return (post.mock.lastCall![0] as { page: StoreDraft["config"] }).page.home[0].title;
};

beforeEach(() => {
  sent.length = 0; draft = draftOf(); session = null; answer = () => undefined;
  for (const client of [sharedApi, customerApi]) client.defaults.adapter = adapter;
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); sessionStorage.clear(); });

describe("the store assistant in the studio", () => {
  it("asks once with what the owner already said, then shows three pages and the reasons", async () => {
    await open({ description: "Bán bàn ghế cho căn hộ nhỏ" });
    expect(await screen.findByText(/đang soạn ba trang/)).toBeVisible();
    expect(commands()).toEqual([expect.objectContaining({ path: root, body: { expectedVersion: "1", description: "Bán bàn ghế cho căn hộ nhỏ" }, key: expect.any(String) })]);
    session = sessionOf();
    const group = await options();
    expect(within(group).getAllByRole("button")).toHaveLength(3);
    expect(within(group).getByRole("button", { name: /Vừa căn hộ/ })).toHaveAttribute("aria-pressed", "true");
    expect(within(group).getByRole("button", { name: /Vừa căn hộ/ })).toHaveTextContent("Cân nhắc: Phải khai số đo.");
    click(/Theo phòng/);
    expect(await shown()).toBe("Theo phòng");
    click("Xem bản hiện tại");
    expect(await shown()).toBe("Góc của bạn");
    expect(button("Dùng phương án này làm bản nháp")).toBeDisabled();
    // Looking and choosing cost nothing.
    expect(commands()).toHaveLength(1);
  });

  it("does not spend another run when a session started from intake expires", async () => {
    await open({ description: "Bán bàn ghế cho căn hộ nhỏ" });
    await screen.findByText(/đang soạn ba trang/);
    session = sessionOf();
    await options();
    refuse("/runs", 404, "SESSION_NOT_FOUND");
    fill(/^Sửa “/, "Đổi màu");
    click("Sửa phương án");
    expect(await screen.findByText(/Bộ phương án này đã hết hạn/)).toBeVisible();
    expect(commands().map(({ path }) => path)).toEqual([root, `${root}/9/runs`]);
  });

  it("does not auto-propose after latest session load fails and only sends the edited brief manually", async () => {
    answer = ({ path, method }) => path === root && method === "get" ? { status: 503, data: { error: { code: "ASSISTANT_UNAVAILABLE" } } } : undefined;
    await open({ description: "Bán bàn ghế cho căn hộ nhỏ" });
    expect(await screen.findByText(/chưa trả lời được/)).toBeVisible();
    expect(commands()).toEqual([]);

    answer = () => undefined;
    fill("Bạn muốn cửa hàng trông thế nào?", "Bán tủ gỗ tự nhiên");
    click("Xin 3 phương án");
    expect(await screen.findByText(/đang soạn ba trang/)).toBeVisible();
    expect(commands()).toEqual([expect.objectContaining({
      path: root,
      body: { expectedVersion: "1", description: "Bán tủ gỗ tự nhiên" },
    })]);
  });

  it("finds the session again after the tab was closed", async () => {
    session = sessionOf();
    await open();
    expect(within(await options()).getAllByRole("button")).toHaveLength(3);
    expect(commands()).toEqual([]);
  });

  it.each(["options", "refine"] as const)("keeps %s feedback and focus at the submitting form", async (kind) => {
    session = sessionOf();
    await open(); await options();
    const editing = kind === "refine";
    fill(editing ? /^Sửa “/ : /Bạn muốn cửa hàng/, "Đẹp hơn");
    const submit = button(editing ? "Sửa phương án" : "Xin 3 phương án mới");
    const form = submit.closest("form")!;
    const run = { runId: "32", kind, status: "queued", question: null, errorCode: null } as const;
    answer = ({ path }) => { if (path.endsWith("/runs")) session = sessionOf({ run }); return undefined; };
    submit.focus();
    fireEvent.click(submit);
    // jsdom does not blur an already focused button when disabled, but browsers do.
    expect(submit).toBeEnabled();
    expect(submit).toHaveFocus();
    expect(submit).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(submit);
    fireEvent.submit(form);
    const region = within(form).getByRole("status");
    await within(region).findByText(editing ? /đang sửa trang/ : /đang soạn ba trang/);
    await waitFor(() => expect(looks()).toBe(1));
    fireEvent.submit(form);
    expect(submit).toHaveFocus();
    expect(submit).toBeEnabled();
    session = sessionOf({ run: { ...run, status: "succeeded", question: "Bạn muốn đổi gì?" } });
    await within(region).findByText(/Trợ lý cần hỏi lại: Bạn muốn đổi gì/, {}, { timeout: 3000 });
    expect(within(screen.getByRole("region", { name: "Trợ lý thiết kế" })).getAllByRole("status")).toEqual([region]);
    expect(submit).toHaveFocus();
    expect(submit).not.toHaveAttribute("aria-disabled", "true");
    expect(commands()).toHaveLength(1);
  });

  it("places a restored question with the edit that prompted it", async () => {
    session = sessionOf({ run: { runId: "32", kind: "refine", status: "succeeded", errorCode: null, question: "Bạn muốn đổi gì?" } });
    await open(); await options();
    const form = button("Sửa phương án").closest("form")!;
    expect(within(form).getByRole("status")).toHaveTextContent("Trợ lý cần hỏi lại: Bạn muốn đổi gì?");
    expect(commands()).toHaveLength(0);
  });

  it("blocks both forms during polling and keeps a failed edit beside the instruction", async () => {
    const run = { runId: "32", kind: "refine", status: "running", errorCode: null, question: null } as const;
    session = sessionOf({ run });
    await open(); await options();
    const form = button("Sửa phương án").closest("form")!;
    fill(/^Sửa “/, "Đổi màu");
    fill(/Bạn muốn cửa hàng/, "Bán bàn ghế");
    fireEvent.submit(form);
    fireEvent.submit(button("Xin 3 phương án mới").closest("form")!);
    session = sessionOf({ run: { ...run, status: "failed", errorCode: "TIMEOUT" } });
    await screen.findByText(/làm quá lâu/, {}, { timeout: 3000 });
    expect(commands()).toHaveLength(0);
    expect(within(form).getByRole("status")).toHaveTextContent(/làm quá lâu/);
  });

  it("keeps keyboard focus on the edit field and reports a rejected request there", async () => {
    session = sessionOf();
    await open(); await options();
    refuse("/runs", 429, "QUOTA_EXCEEDED");
    const input = screen.getByLabelText(/^Sửa “/);
    fill(/^Sửa “/, "Đẹp hơn");
    input.focus();
    const form = input.closest("form")!;
    fireEvent.submit(form);
    expect(input).toBeEnabled();
    expect(input).toHaveFocus();
    await within(form).findByText(/hết lượt/);
    expect(input).toHaveFocus();
  });

  it("returns focus without scrolling if the expired session removes the edit form", async () => {
    session = sessionOf();
    await open(); await options();
    refuse("/runs", 404, "SESSION_NOT_FOUND");
    fill(/^Sửa “/, "Đổi màu");
    const brief = screen.getByLabelText(/Bạn muốn cửa hàng/);
    const focus = vi.spyOn(brief, "focus");
    button("Sửa phương án").focus();
    click("Sửa phương án");
    await within(brief.closest("form")!).findByText(/Bộ phương án này đã hết hạn/);
    expect(brief).toHaveFocus();
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it("asks less and less often, and stops once the run ended or the screen is left", async () => {
    session = working();
    await open();
    await screen.findByText(/đang soạn ba trang/);
    vi.useFakeTimers();
    click("Tự chỉnh trang");
    click("Gợi ý 3 phương án");
    await act(() => vi.advanceTimersByTimeAsync(0));
    const before = looks();
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    const asked = looks() - before;
    expect(asked).toBeGreaterThan(3);
    expect(asked).toBeLessThan(9);
    session = sessionOf();
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    const after = looks();
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(looks()).toBe(after);
    click("Tự chỉnh trang");
    session = working();
    click("Gợi ý 3 phương án");
    await act(() => vi.advanceTimersByTimeAsync(0));
    const left = looks();
    click("Tự chỉnh trang");
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(looks()).toBe(left);
  });

  it.each([
    { status: 0 },
    { status: 503, data: { error: { code: "ASSISTANT_UNAVAILABLE" } } },
    { status: 429, data: { error: { code: "RATE_LIMITED" } } },
  ])(
    "keeps asking after a transient failure ($status)", async error => {
    session = working();
    answer = ({ path }) => path === `${root}/9` ? error : undefined;
    await open();
    expect(await screen.findByText(/Mất kết nối/, {}, { timeout: 3_000 })).toBeVisible();
    session = sessionOf(); answer = () => undefined;
    expect(await screen.findByRole("group", { name: "Các phương án" }, { timeout: 4_000 })).toBeVisible();
  });

  it("preserves existing candidates during a transient 503 while polling a refine run", async () => {
    session = sessionOf();
    await open(); await options();
    fill(/^Sửa “/, "Đổi màu");
    const run = { runId: "32", kind: "refine", status: "running", errorCode: null, question: null } as const;
    let reads = 0;
    answer = ({ path, method }) => {
      if (path.endsWith("/runs") && method === "post") {
        session = sessionOf({ run });
        return undefined;
      }
      if (path === `${root}/9` && method === "get") {
        reads += 1;
        // First read finishes `ask()` so polling starts; subsequent polling reads hit a transient 503.
        if (reads > 1) return { status: 503, data: { error: { code: "SERVICE_UNAVAILABLE" } } };
      }
      return undefined;
    };
    click("Sửa phương án");
    expect(await screen.findByText(/Mất kết nối/, {}, { timeout: 3_000 })).toBeVisible();
    expect(within(screen.getByRole("group", { name: "Các phương án" })).getAllByRole("button")).toHaveLength(3);
    session = sessionOf({ run: { ...run, status: "succeeded" } });
    answer = () => undefined;
    await waitFor(() => expect(screen.queryByText(/Mất kết nối/)).toBeNull(), { timeout: 4_000 });
    expect(within(screen.getByRole("group", { name: "Các phương án" })).getAllByRole("button")).toHaveLength(3);
  });

  it("cancels a run", async () => {
    session = working();
    await open();
    fireEvent.click(await screen.findByRole("button", { name: "Hủy yêu cầu" }));
    expect(await screen.findByText("Đã hủy yêu cầu.")).toBeVisible();
    expect(commands()).toEqual([expect.objectContaining({ path: `${root}/9/runs/31/cancel` })]);
  });

  it("changes one page in words, keeps what is locked and keeps every older page", async () => {
    session = sessionOf();
    await open(); await options();
    click(/Theo phòng/);
    fill(/^Sửa “Theo phòng”/, "Đưa tìm theo kích thước lên đầu");
    fireEvent.click(screen.getByRole("checkbox", { name: "Màu" }));
    const changed = candidate("4", "Theo phòng", { runId: "32", parentId: "2", changed: ["home"] });
    answer = ({ path }) => { if (path.endsWith("/runs")) session = sessionOf({ candidates: [...three, changed], run: { runId: "32", kind: "refine", status: "succeeded", errorCode: null, question: null } }); return undefined; };
    click("Sửa phương án");
    const made = await screen.findByRole("button", { name: /^Theo phòng · bản 2/ });
    expect(made).toHaveAttribute("aria-pressed", "true");
    expect(made).toHaveTextContent("Sửa từ “Theo phòng”. Đã đổi: trang chủ");
    expect(within(button("Sửa phương án").closest("form")!).getByRole("status")).toHaveTextContent("Đã đổi: trang chủ");
    expect(commands()).toEqual([expect.objectContaining({ path: `${root}/9/runs`, body: { kind: "refine", candidateId: "2", instruction: "Đưa tìm theo kích thước lên đầu", locked: ["palette"] } })]);
    click(/Ảnh lớn/);
    expect(await shown()).toBe("Ảnh lớn");
    expect(commands()).toHaveLength(1);
  });

  it("shows the question of the assistant and leaves the words to change", async () => {
    session = sessionOf();
    await open(); await options();
    fill(/^Sửa “Vừa căn hộ”/, "Đẹp hơn");
    answer = ({ path }) => { if (path.endsWith("/runs")) session = sessionOf({ run: { runId: "32", kind: "refine", status: "succeeded", errorCode: null, question: "Bạn muốn đổi màu hay đổi ảnh?" } }); return undefined; };
    click("Sửa phương án");
    expect(await screen.findByText(/Bạn muốn đổi màu hay đổi ảnh\?/)).toBeVisible();
    expect(screen.getByLabelText(/^Sửa “Vừa căn hộ”/)).toHaveValue("Đẹp hơn");
  });

  it("makes a proposal the draft, and editing goes on from it", async () => {
    session = sessionOf();
    await open(); await options();
    click(/Ảnh lớn/);
    click("Dùng phương án này làm bản nháp");
    expect(await screen.findByText(/Đã dùng phương án làm bản nháp/)).toBeVisible();
    expect(commands()).toEqual([expect.objectContaining({ path: `${root}/9/apply`, body: { expectedVersion: "1", candidateId: "3" }, key: expect.any(String) })]);
    click(/^Phần mở đầu/);
    expect(screen.getByLabelText("Tiêu đề")).toHaveValue("Ảnh lớn");
  });

  it("sends the same key again after a lost answer", async () => {
    session = sessionOf();
    await open(); await options();
    let fails = true;
    answer = ({ path }) => path.endsWith("/apply") && fails ? { status: 0 } : undefined;
    click("Dùng phương án này làm bản nháp");
    expect(await screen.findByRole("alert")).toHaveTextContent("Không thể kết nối");
    fails = false;
    click("Dùng phương án này làm bản nháp");
    await screen.findByText(/Đã dùng phương án/);
    const [first, second] = commands();
    expect(second).toEqual(first);
  });

  it("asks before it replaces edits that are not saved", async () => {
    await open();
    click(/^Phần mở đầu/); fill("Tiêu đề", "Tôi đang sửa");
    session = sessionOf();
    click("Gợi ý 3 phương án"); await options();
    click("Dùng phương án này làm bản nháp");
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("chưa lưu sẽ mất");
    fireEvent.click(within(dialog).getByRole("button", { name: "Để sau" }));
    expect(commands()).toEqual([]);
    click("Dùng phương án này làm bản nháp");
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Dùng phương án" }));
    await screen.findByText(/Đã dùng phương án/);
  });

  it("never applies pages made for an older draft, and offers new ones", async () => {
    draft = draftOf({ version: "2" }); session = sessionOf();
    await open();
    click("Gợi ý 3 phương án"); await options();
    expect(screen.getByText(/Bản nháp đã đổi từ khi trợ lý soạn/)).toBeVisible();
    expect(button("Dùng phương án này làm bản nháp")).toBeDisabled();
    fill("Bạn muốn cửa hàng trông thế nào?", "Nền kem");
    click("Xin 3 phương án mới");
    await waitFor(() => expect(commands()).toEqual([expect.objectContaining({ path: root, body: { expectedVersion: "2", description: "Nền kem" } })]));
  });

  it("says why a proposal can no longer be used", async () => {
    session = sessionOf();
    await open(); await options();
    refuse("/apply", 400, "INVALID_INPUT");
    click("Dùng phương án này làm bản nháp");
    expect(await screen.findByText(/không còn trong cửa hàng/)).toBeVisible();
    refuse("/apply", 409, "STALE_DRAFT");
    click("Dùng phương án này làm bản nháp");
    expect(await screen.findByText(/Bản nháp đã thay đổi ở nơi khác/)).toBeVisible();
    expect(button("Dùng phương án này làm bản nháp")).toBeDisabled();
  });

  it.each([[503, "ASSISTANT_UNAVAILABLE", /chưa trả lời được/], [429, "QUOTA_EXCEEDED", /hết lượt/]])("goes on with the samples of this device after %s", async (status, code, words) => {
    await open();
    click("Gợi ý 3 phương án");
    await screen.findByLabelText("Bạn muốn cửa hàng trông thế nào?");
    refuse(root, status, code);
    fill("Bạn muốn cửa hàng trông thế nào?", "Xem nhanh thông số, nền kem");
    click("Xin 3 phương án");
    expect(await screen.findByText(words)).toBeVisible();
    click("Dùng mẫu có sẵn");
    expect(screen.getByText(/Mẫu có sẵn · Gợi ý trên thiết bị/)).toBeVisible();
    expect(within(screen.getByRole("group", { name: "Ba hướng thiết kế" })).getAllByRole("button")[0]).toHaveTextContent("Vừa căn hộ");
  });

  it("shows why a run failed and keeps the words", async () => {
    await open({ description: "Bán sofa" });
    await screen.findByText(/đang soạn ba trang/);
    session = working({ run: { runId: "31", kind: "options", status: "failed", errorCode: "TIMEOUT", question: null } });
    expect(await screen.findByText(/làm quá lâu/, {}, { timeout: 3_000 })).toBeVisible();
    expect(screen.getByLabelText("Bạn muốn cửa hàng trông thế nào?")).toHaveValue("Bán sofa");
  });

  it("opens the draft when the assistant cannot be reached", async () => {
    answer = ({ path, method }) => path === root && method === "get" ? { status: 503, data: {} } : undefined;
    await open();
    expect(button("Gợi ý 3 phương án")).toBeEnabled();
  });

  it("forgets the proposals the owner does not want", async () => {
    session = sessionOf();
    await open(); await options();
    click("Bỏ các phương án");
    expect(await screen.findByRole("button", { name: "Gợi ý 3 phương án" })).toBeVisible();
    expect(commands()).toEqual([expect.objectContaining({ path: `${root}/9/discard` })]);
  });

  it("answers the example shops on this device", async () => {
    await open({ layout: "list", palette: "cream" });
    expect(screen.getByText(/Mẫu có sẵn · Gợi ý trên thiết bị/)).toBeVisible();
    expect(sent.some(({ path }) => path.startsWith(root))).toBe(false);
  });
});
