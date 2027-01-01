import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, type AxiosAdapter } from "axios";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { customerApi } from "../../src/middlewares/axiosConfig";
import { PortfolioPage } from "../../src/pages/StoreStudio/PortfolioPage";
import { storeStudio, type MyStore } from "../../src/services/storeStudio";

const shop = (storeId: string, name: string, slug: string, role = "STORE_OWNER"): MyStore =>
  ({ storeId, name, slug, industryCode: "general", status: "active", role });
const may = shop("7", "Mây", "may-wear");
const nep = shop("9007199254740993", "Nếp", "nep", "SALES_STAFF");
const happyshop = shop("1", "HappyShop", "happyshop");
const industries = [
  { code: "general", label: "Cửa hàng tổng hợp", categories: ["Giày dép", "Quần áo"] },
  { code: "fashion", label: "Thời trang & phụ kiện", categories: ["Quần áo", "Túi xách"] },
];
const owns = (storeId: string) => [{ roleCode: "CUSTOMER", scope: { type: "global" } }, { roleCode: "STORE_OWNER", scope: { type: "store", storeId } }];
const both = [{ roleCode: "SALES_STAFF", scope: { type: "branch", branchId: "5" } }, ...owns("7")];
const sells = [{ roleCode: "CUSTOMER", scope: { type: "global" } }, { roleCode: "SALES_STAFF", scope: { type: "branch", branchId: "5" } }];

type Answer = { status?: number; data?: unknown };
const refused: Answer = { status: 401, data: { error: { code: "UNAUTHENTICATED" } } };
const failure = (status: number, code: string): Answer => ({ status, data: { error: { code } } });
let stores: MyStore[];
let answers: Record<string, (body: unknown) => Answer | Promise<Answer>>;
const sent: { method: string; path: string; token: unknown; key: unknown; body: unknown }[] = [];
const calls = (path: string) => sent.filter((call) => call.path === path);
const adapter: AxiosAdapter = async (config) => {
  const path = config.url!;
  const body = config.data ? JSON.parse(config.data as string) as unknown : undefined;
  sent.push({ method: config.method!, path, token: config.headers.get("Authorization"), key: config.headers.get("Idempotency-Key"), body });
  const { status = 200, data } = await (answers[path]?.(body) ?? { status: 404, data: {} });
  const response = { config, data, status, statusText: "", headers: {} };
  if (status >= 400) throw new AxiosError("Refused", "ERR_BAD_REQUEST", config, undefined, response);
  return response;
};
const profile = (roles: unknown[], accountId = "9") => ({ data: { EC: 0, DT: { accountId, customerId: "21", employeeId: null, roles } } });
const ended = vi.fn();
let visit: ReturnType<typeof vi.spyOn>;

const open = async (accountId?: string) => {
  const view = render(<MemoryRouter initialEntries={["/studio"]}><Routes>
    <Route path="/studio" element={<PortfolioPage accountId={accountId} />} />
    <Route path="/studio/:id" element={<p>Đang mở bản nháp</p>} />
  </Routes></MemoryRouter>);
  await screen.findByRole("heading", { level: 1, name: "Cửa hàng của tôi" });
  return view;
};
const manage = (name: string) => screen.getByRole("link", { name: `Quản lý bán hàng ${name}` });
const stored = () => Object.keys(sessionStorage).filter((key) => /admin/i.test(key)).sort();
const comeBack = async () => { await act(async () => { document.dispatchEvent(new Event("visibilitychange")); }); };

beforeEach(() => {
  sent.length = 0; stores = [may, nep, happyshop];
  sessionStorage.setItem("token", "mine");
  answers = {
    "/me/stores": () => ({ data: { data: stores } }),
    "/industries": () => ({ data: { data: industries } }),
    "/stores/7/profile": () => profile(owns("7")),
    [`/stores/${nep.storeId}/profile`]: () => profile(sells),
    "/stores/1/profile": () => profile(owns("1")),
    "/stores": () => ({ status: 201, data: { data: { storeId: "42", slug: "goc-pho", draftRevisionId: "57", version: "1" } } }),
  };
  customerApi.defaults.adapter = adapter;
  visit = vi.spyOn(storeStudio, "visit").mockImplementation(() => undefined);
  window.addEventListener("sales:session-expired", ended);
});
afterEach(() => {
  cleanup(); vi.restoreAllMocks(); sessionStorage.clear(); ended.mockClear();
  window.removeEventListener("sales:session-expired", ended);
});

describe("Opening a shop from the list", () => {
  it.each([
    [may, "store:7:", "STORE_OWNER", null, "/stores/7/admin"],
    [nep, `store:${nep.storeId}:`, "SALES_STAFF", "5", `/stores/${nep.storeId}/admin`],
    [happyshop, "", "STORE_OWNER", null, "/admin"],
  ])("uses the session of the list, in the role the shop confirms (%#)", async (store, prefix, role, branchId, address) => {
    await open();
    fireEvent.click(manage(store.name));
    await waitFor(() => expect(visit).toHaveBeenCalledWith(address));
    expect(calls(`/stores/${store.storeId}/profile`)).toMatchObject([{ method: "get", token: "Bearer mine" }]);
    expect(stored()).toEqual([`${prefix}adminInfo`, `${prefix}adminToken`]);
    // The very token of the list, so the back office ends together with it.
    expect(sessionStorage.getItem(`${prefix}adminToken`)).toBe("mine");
    expect(JSON.parse(sessionStorage.getItem(`${prefix}adminInfo`)!)).toMatchObject({ token: "mine", accountId: "9", adminId: "9", role, branchId });
    expect(sessionStorage.getItem("token")).toBe("mine");
  });

  it("takes a click that comes the moment the list appears", async () => {
    const eager = new MutationObserver(() => {
      const link = screen.queryByRole("link", { name: "Quản lý bán hàng Mây" });
      if (link) { eager.disconnect(); link.click(); }
    });
    eager.observe(document.body, { childList: true, subtree: true });
    await open();
    await waitFor(() => expect(visit).toHaveBeenCalledWith("/stores/7/admin"));
  });

  it("works as the owner in a shop where the owner is also on the staff", async () => {
    answers["/stores/7/profile"] = () => profile(both);
    await open();
    fireEvent.click(manage("Mây"));
    await waitFor(() => expect(visit).toHaveBeenCalled());
    expect(JSON.parse(sessionStorage.getItem("store:7:adminInfo")!)).toMatchObject({ role: "STORE_OWNER", branchId: null });
  });

  it("says a shop is gone when it has taken the role away, and keeps everything else", async () => {
    await open();
    answers[`/stores/${nep.storeId}/profile`] = () => { stores = [may, happyshop]; return refused; };
    fireEvent.click(manage("Nếp"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Bạn không còn quyền vào Nếp");
    expect(screen.queryByRole("link", { name: "Quản lý bán hàng Nếp" })).toBeNull();
    expect(visit).not.toHaveBeenCalled();
    expect(stored()).toEqual([]);
    expect([sessionStorage.getItem("token"), ended.mock.calls]).toEqual(["mine", []]);
    fireEvent.click(manage("Mây"));
    await waitFor(() => expect(visit).toHaveBeenCalledWith("/stores/7/admin"));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("goes back to the sign-in when the session itself has ended", async () => {
    await open();
    answers["/stores/7/profile"] = answers["/me/stores"] = () => refused;
    fireEvent.click(manage("Mây"));
    await waitFor(() => expect(ended).toHaveBeenCalledTimes(1));
    expect(sessionStorage.getItem("token")).toBeNull();
    expect(visit).not.toHaveBeenCalled();
  });

  it.each([
    ["the server is unavailable", () => failure(503, "AUTHORIZATION_UNAVAILABLE")],
    ["the shop refuses but is still in the list", () => refused],
    ["the answer is about another shop", () => profile(owns("8"))],
    ["the account is only a customer there", () => profile([owns("7")[0]])],
    ["the answer makes no sense", () => ({ data: "<html>" })],
  ])("stays on the list when %s, and can try again", async (_case, answer) => {
    await open();
    const working = answers["/stores/7/profile"];
    answers["/stores/7/profile"] = answer;
    fireEvent.click(manage("Mây"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Chưa mở được Mây");
    expect([visit.mock.calls, stored(), sessionStorage.getItem("token")]).toEqual([[], [], "mine"]);
    answers["/stores/7/profile"] = working;
    fireEvent.click(manage("Mây"));
    await waitFor(() => expect(visit).toHaveBeenCalledWith("/stores/7/admin"));
  });

  it("opens one shop at a time and drops an answer for a session that was replaced", async () => {
    let answer!: (value: Answer) => void;
    answers["/stores/7/profile"] = () => new Promise<Answer>((resolve) => { answer = resolve; });
    await open();
    fireEvent.click(manage("Mây"));
    await waitFor(() => expect(manage("Mây")).toHaveAttribute("aria-busy", "true"));
    fireEvent.click(manage("Mây")); fireEvent.click(manage("Nếp"));
    expect(sent.filter(({ path }) => path.endsWith("/profile"))).toHaveLength(1);
    sessionStorage.setItem("token", "someone-else");
    await act(async () => answer(profile(owns("7"))));
    expect(visit).not.toHaveBeenCalled();
    expect(stored()).toEqual([]);
  });

  it("leaves a new tab to the browser", async () => {
    await open();
    const kept: boolean[] = [];
    const browser = (event: Event) => { kept.push(!event.defaultPrevented); event.preventDefault(); };
    window.addEventListener("click", browser);
    for (const how of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }]) fireEvent.click(manage("Mây"), how);
    window.removeEventListener("click", browser);
    expect(kept).toEqual([true, true, true]);
    expect(sent.some(({ path }) => path.endsWith("/profile"))).toBe(false);
  });

  it("reads the list again when the person comes back to the page", async () => {
    await open();
    fireEvent.click(manage("Mây"));
    await waitFor(() => expect(visit).toHaveBeenCalled());
    fireEvent.change(screen.getByLabelText("Tên cửa hàng"), { target: { value: "Góc Phố" } });
    stores = [may];
    await comeBack();
    await waitFor(() => expect(screen.getAllByRole("article")).toHaveLength(1));
    // The browser may bring the page back as it was left, with the shop still opening.
    expect(manage("Mây")).not.toHaveAttribute("aria-busy", "true");
    expect(screen.getByLabelText("Tên cửa hàng")).toHaveValue("Góc Phố");
    answers["/me/stores"] = () => failure(503, "STUDIO_UNAVAILABLE");
    await comeBack();
    expect(screen.getAllByRole("article")).toHaveLength(1);
  });

  it("aborts an in-flight store enter when visibilitychange brings the list back (FE-24)", async () => {
    let finish!: (value: Answer) => void;
    answers["/stores/7/profile"] = () => new Promise<Answer>((resolve) => { finish = resolve; });
    await open();
    fireEvent.click(manage("Mây"));
    await waitFor(() => expect(manage("Mây")).toHaveAttribute("aria-busy", "true"));
    await comeBack();
    await act(async () => finish(profile(owns("7"))));
    expect(visit).not.toHaveBeenCalled();
    expect(manage("Mây")).not.toHaveAttribute("aria-busy", "true");
  });
});

describe("The list itself", () => {
  it("welcomes an account without a shop", async () => {
    stores = [];
    await open();
    expect(screen.getByText(/Bạn chưa có cửa hàng nào/)).toBeVisible();
    expect(screen.queryByRole("article")).toBeNull();
    expect(screen.getByRole("button", { name: "Tạo bản nháp" })).toBeVisible();
  });

  it("offers a retry when the list cannot be read", async () => {
    answers["/me/stores"] = () => failure(503, "STUDIO_UNAVAILABLE");
    render(<MemoryRouter><PortfolioPage /></MemoryRouter>);
    expect(screen.getByRole("status")).toHaveTextContent("Đang tải");
    expect(await screen.findByRole("alert", { name: "Không tải được cửa hàng" })).toBeVisible();
    answers["/me/stores"] = () => ({ data: { data: stores } });
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(await screen.findAllByRole("article")).toHaveLength(3);
  });
});

const card = (name: string) => screen.getByRole("radio", { name });
const name = () => screen.getByLabelText("Tên cửa hàng");
const slug = () => screen.getByLabelText("Địa chỉ dự kiến");
const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });
const create = () => fireEvent.click(screen.getByRole("button", { name: /^Tạo bản nháp/ }));
const fill = () => { fireEvent.click(card("Cửa hàng tổng hợp")); type(name(), "Góc Phố"); };

describe("Creating a shop", () => {
  it("offers every solution as a card with its goods, from the server", async () => {
    await open();
    const cards = within(screen.getByRole("radiogroup", { name: "Giải pháp" })).getAllByRole("radio");
    expect(cards.map((item) => item.getAttribute("value"))).toEqual(["general", "fashion"]);
    expect(cards.some((item) => (item as HTMLInputElement).checked)).toBe(false);
    expect(card("Cửa hàng tổng hợp")).toHaveAccessibleDescription("Giày dép · Quần áo");
    fill(); create();
    expect(await screen.findByText("Đang mở bản nháp")).toBeVisible();
    expect(calls("/stores")).toMatchObject([{ method: "post", body: { name: "Góc Phố", slug: "goc-pho", industryCode: "general" } }]);
  });

  it("points at every field that needs work and sends nothing", async () => {
    await open();
    create();
    expect(screen.getByRole("radiogroup")).toHaveAccessibleDescription("Hãy chọn một giải pháp.");
    expect(name()).toHaveAccessibleDescription(/Tên dài từ 2 đến 100 ký tự/);
    expect(slug()).toHaveAccessibleDescription(/Địa chỉ dài từ 3 đến 48 ký tự/);
    expect(card("Cửa hàng tổng hợp")).toHaveFocus();
    fireEvent.click(card("Cửa hàng tổng hợp"));
    expect(screen.getByRole("radiogroup")).not.toHaveAttribute("aria-invalid", "true");
    for (const value of ["G", "a".repeat(101), "Góc <b>", "   "]) {
      type(name(), value); type(slug(), "goc-pho"); create();
      expect(name(), value).toBeInvalid(); expect(name()).toHaveFocus();
    }
    // Pressing the button again takes the focus away, and the same field has to get it back.
    screen.getByRole("button", { name: "Tạo bản nháp" }).focus(); create();
    expect(name()).toHaveFocus();
    type(name(), "Góc Phố");
    expect(name()).toBeValid();
    for (const value of ["go", "a".repeat(49), "góc-phố", "goc--pho", "-goc", "goc pho"]) {
      type(slug(), value); create();
      expect(slug(), value).toBeInvalid(); expect(slug()).toHaveFocus();
    }
    expect(calls("/stores")).toEqual([]);
  });

  it.each([
    [409, "SLUG_TAKEN", "Địa chỉ này đã được sử dụng. Hãy chọn địa chỉ khác."],
    // The form has checked the rest, so only an address kept for the system is left.
    [400, "INVALID_INPUT", "Địa chỉ này dành riêng cho hệ thống. Hãy chọn địa chỉ khác."],
  ])("shows %i %s at the address and keeps the rest of the form", async (status, code, message) => {
    await open();
    answers["/stores"] = () => failure(status, code);
    fill(); create();
    await waitFor(() => expect(slug()).toHaveAccessibleDescription(expect.stringContaining(message)));
    await waitFor(() => expect(slug()).toHaveFocus());
    expect([name(), slug()].map((field) => (field as HTMLInputElement).value)).toEqual(["Góc Phố", "goc-pho"]);
    expect(card("Cửa hàng tổng hợp")).toBeChecked();
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    answers["/stores"] = () => ({ status: 201, data: { data: { storeId: "42", slug: "goc-pho-2", draftRevisionId: "57", version: "1" } } });
    type(slug(), "goc-pho-2");
    expect(screen.queryByRole("alert")).toBeNull();
    create();
    expect(await screen.findByText("Đang mở bản nháp")).toBeVisible();
    const [first, second] = calls("/stores");
    expect(second.body).toEqual({ name: "Góc Phố", slug: "goc-pho-2", industryCode: "general" });
    expect(second.key).not.toBe(first.key);
  });

  it("shows a closed solution at the cards, and other failures under the form", async () => {
    await open();
    answers["/stores"] = () => failure(409, "SOLUTION_UNAVAILABLE");
    fill(); create();
    await waitFor(() => expect(screen.getByRole("radiogroup")).toHaveAccessibleDescription(/tạm ngừng nhận cửa hàng mới/));
    answers["/stores"] = () => failure(403, "VERIFIED_ACCOUNT_REQUIRED");
    fireEvent.click(card("Thời trang & phụ kiện")); create();
    expect(await screen.findByText("Cần xác minh tài khoản để lưu cửa hàng.")).toHaveAttribute("role", "alert");
    for (const field of [name(), slug()]) expect(field).toBeValid();
  });

  it("lets the assistant fill the same form", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Góc Phố" }));
    expect(card("Cửa hàng tổng hợp")).toBeChecked();
    expect(name()).toHaveValue("Góc Phố");
    expect(calls("/stores")).toEqual([]);
    create();
    await screen.findByText("Đang mở bản nháp");
    expect(calls("/stores")).toHaveLength(1);
  });
});

describe("An unfinished form", () => {
  it("is still there after a reload, with the command that may already have worked", async () => {
    const first = await open("9");
    answers["/stores"] = () => failure(503, "STUDIO_UNAVAILABLE");
    fireEvent.click(screen.getByRole("button", { name: "Góc Phố" }));
    type(slug(), "goc-pho-q1"); create();
    await screen.findByRole("alert");
    // What the person told the assistant stays on the page only.
    expect(JSON.stringify(Object.entries(sessionStorage))).not.toMatch(/bán giày|cà phê/);
    first.unmount();

    await open("9");
    expect([name(), slug()].map((field) => (field as HTMLInputElement).value)).toEqual(["Góc Phố", "goc-pho-q1"]);
    expect(card("Cửa hàng tổng hợp")).toBeChecked();
    answers["/stores"] = () => ({ status: 201, data: { data: { storeId: "42", slug: "goc-pho-q1", draftRevisionId: "57", version: "1" } } });
    create();
    await screen.findByText("Đang mở bản nháp");
    const [before, after] = calls("/stores");
    expect([after.key, after.body]).toEqual([before.key, before.body]);
    cleanup();

    await open("9");
    expect([name(), slug()].map((field) => (field as HTMLInputElement).value)).toEqual(["", ""]);
    expect(Object.keys(sessionStorage)).toEqual(["token"]);
  });

  it("keeps following the name until the address is edited", async () => {
    const first = await open("9");
    type(name(), "Góc");
    first.unmount();
    await open("9");
    type(name(), "Góc Phố");
    expect(slug()).toHaveValue("goc-pho");
  });

  it("belongs to the account that typed it", async () => {
    const first = await open("9");
    fill(); first.unmount();
    const other = await open("10");
    expect(name()).toHaveValue("");
    expect(document.body).not.toHaveTextContent("goc-pho");
    other.unmount();
    await open("9");
    expect(name()).toHaveValue("Góc Phố");
  });

  it.each(["{", "[]", "null", '{"name":7}', '{"name":"Góc","slug":[],"industryCode":"general"}', '{"name":"Góc","industryCode":"general","sent":{"payload":"{}"}}'])(
    "ignores a damaged copy: %s", async (value) => {
      sessionStorage.setItem("store-create:9", value);
      await open("9");
      expect(name()).toHaveValue("");
    });

  it("forgets a solution the server no longer offers", async () => {
    sessionStorage.setItem("store-create:9", JSON.stringify({ name: "Góc Phố", industryCode: "grocery" }));
    await open("9");
    expect(name()).toHaveValue("Góc Phố");
    create();
    expect(screen.getByRole("radiogroup")).toHaveAccessibleDescription("Hãy chọn một giải pháp.");
  });
});
