import { act, cleanup, configure, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, type AxiosAdapter } from "axios";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Everything below is loaded by the back office of shop 7, in a browser that is also signed in to happyshop.
const socket = vi.hoisted(() => {
  window.history.replaceState({}, "", "/stores/7/admin");
  sessionStorage.setItem("token", "happyshop-customer");
  sessionStorage.setItem("user", JSON.stringify({ userId: "7", token: "happyshop-customer" }));
  sessionStorage.setItem("adminToken", "happyshop-admin");
  sessionStorage.setItem("adminInfo", JSON.stringify({ accountId: "1", role: "SUPER_ADMIN", token: "happyshop-admin" }));
  return { io: vi.fn() };
});
vi.mock("socket.io-client", () => ({ io: socket.io }));
import App from "../../../src/App";
import sharedApi, { adminApi, customerApi } from "../../../src/middlewares/axiosConfig";
import { storeProducts } from "../../../src/services/storeProductService";
import store from "../../../src/store/store";
import { unsavedForm } from "../../../src/utils/unsavedForm";
import { logoutAdmin } from "../../../src/store/slices/adminSlice";

// The pages load on demand, and the first load of each one is slow while other test files run beside this one.
configure({ asyncUtilTimeout: 10_000 });

const base = "/api/v1/stores/7";
const sent: { url: string; authorization: unknown }[] = [];
let role = "STORE_OWNER";
let scope: object = { type: "store", storeId: "7" };
let profile: () => { status?: number; data: unknown };
let refuseAll = false;

const adapter: AxiosAdapter = async (config) => {
  const url = `${config.baseURL}${config.url}`;
  sent.push({ url, authorization: config.headers.get("Authorization") });
  const reply = (data: unknown, status = 200) => {
    const response = { config, data, status, statusText: "", headers: {} };
    if (status !== 200) throw new AxiosError("Refused", "ERR_BAD_REQUEST", config, undefined, response);
    return response;
  };
  if (refuseAll) return reply({ error: { code: "UNAUTHENTICATED" } }, 401);
  if (url === `${base}/admin/login`) {
    return reply({ EC: 0, EM: "ok", DT: { token: "may-admin", accountId: "9", adminId: "9", employeeId: null, role, roleGrants: [{ roleCode: role, scope }] } });
  }
  if (url === `${base}/catalog/products`) return reply({ data: config.method === "post" ? { id: "80" } : { page: 1, limit: 20, totalItems: 0, items: [] } });
  if (url === `${base}/orders`) return reply({ data: { orders: [], page: 1, limit: 20, totalItems: 0, needs: { refund: 0, exception: 0, payment: 0, overdue: 0, confirm: 0, prepare: 0 } } });
  if (url === `${base}/reports/sales`) return reply({ data: { from: "2026-12-01", to: "2026-12-02", by: "day", sales: "0.0000", orders: 0, refunds: "0.0000", periods: [] } });
  if (url === `${base}/notifications/count`) return reply({ EC: 0, EM: "ok", DT: 0 });
  if (url === `${base}/vouchers`) return reply({ data: { vouchers: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } } });
  if (url === `${base}/conversations/count`) return reply({ data: { needsReply: 0 } });
  if (url === `${base}/conversations`) return reply({ data: { conversations: [], nextCursor: null } });
  if (url === base) { const { status, data } = profile(); return reply(data, status); }
  return reply({ EC: 0, DT: [], pagination: { page: 1, limit: 100, totalItems: 0, totalPages: 0 } });
};
const visit = (path: string) => {
  window.history.replaceState({}, "", `/stores/7${path}`);
  return render(<Provider store={store}><App /></Provider>);
};
const signIn = async () => {
  fireEvent.change(await screen.findByLabelText(/^Tên đăng nhập/), { target: { value: "minh@example.test" } });
  fireEvent.change(screen.getByLabelText("Mật khẩu"), { target: { value: "secret" } });
  fireEvent.click(screen.getByRole("button", { name: "Đăng nhập" }));
};
const address = () => window.location.pathname + window.location.search;
const happyshop = () => ["token", "user", "adminToken", "adminInfo"].map((key) => sessionStorage.getItem(key));
const mine = () => Object.keys(sessionStorage).filter((key) => key.startsWith("store:")).sort();

describe("the back office of another shop", () => {
  const before = happyshop();
  beforeEach(() => {
    sent.length = 0; role = "STORE_OWNER"; scope = { type: "store", storeId: "7" }; refuseAll = false; document.title = "HappyShop";
    profile = () => ({ data: { data: { storeId: "7", slug: "may-wear", name: "Mây", open: false } } });
    for (const client of [sharedApi, customerApi, adminApi]) client.defaults.adapter = adapter;
  });
  afterEach(() => {
    cleanup(); act(() => { store.dispatch(logoutAdmin()); });
    expect(happyshop()).toEqual(before);
    expect(socket.io).not.toHaveBeenCalled();
  });

  it("asks for its own sign-in and says nothing about the shop before it", async () => {
    visit("/admin");
    expect(await screen.findByRole("heading", { name: "Đăng nhập quản trị" })).toBeVisible();
    expect(address()).toBe("/stores/7/admin/login");
    expect(document.title).toBe("Quản trị cửa hàng");
    expect(document.body).not.toHaveTextContent(/happyshop|Mây/i);
    expect(sent).toEqual([]);
  });

  it("opens the shop after sign-in and keeps every call and key inside it", async () => {
    visit("/admin/login");
    await signIn();
    expect(await screen.findByRole("heading", { level: 1, name: "Tổng quan" })).toBeVisible();
    expect(address()).toBe("/stores/7/admin");
    // Once in the sidebar and once above the title of the page.
    expect(within(screen.getByRole("complementary")).getByText("Mây")).toBeVisible();
    expect(screen.getAllByText("Mây")).toHaveLength(2);
    expect(document.title).toBe("Mây · Quản trị");
    expect(within(screen.getAllByRole("banner")[0]).getByText("/s/may-wear")).toBeVisible();
    // The Studio is off here, so there is no list of shops to go to.
    expect(screen.queryByRole("link", { name: "Đổi cửa hàng", hidden: true })).toBeNull();
    expect(mine()).toEqual(["store:7:adminInfo", "store:7:adminToken"]);
    for (const name of ["Sản phẩm", "Tồn kho", "Duyệt yêu cầu kho", "Phiếu chuyển kho", "Đơn hàng", "Tin nhắn", "Banner", "Mã giảm giá", "Chi nhánh", "Danh mục"]) {
      fireEvent.click(within(screen.getByRole("complementary")).getByRole("button", { name }));
      expect((await screen.findAllByRole("heading", { level: 1, name }))[0]).toBeVisible();
      await waitFor(() => expect(document.querySelector("[aria-busy='true']")).toBeNull());
      expect(document.body).not.toHaveTextContent(/happyshop/i);
    }
    for (const name of ["Kích thước", "Vai trò và quyền"]) expect(screen.queryByRole("button", { name })).toBeNull();
    expect(sent.filter(({ url }) => url !== base && !url.startsWith(`${base}/`))).toEqual([]);
    expect(new Set(sent.filter(({ url }) => !url.endsWith("/admin/login")).map(({ authorization }) => authorization))).toEqual(new Set(["Bearer may-admin"]));
    expect(sent.length).toBeGreaterThan(9);
  }, 60_000);

  it("saves a product to this shop and keeps unsaved text apart from happyshop", async () => {
    visit("/admin/login"); await signIn();
    await screen.findByRole("heading", { level: 1, name: "Tổng quan" });
    const product = { name: "Ghế mây", description: null, categoryId: "8", status: "draft", productKind: "chair", attributes: {}, options: [], variants: [] } as const;
    expect(await storeProducts.save({ ...product, options: [], variants: [] })).toEqual({ id: "80" });
    expect(sent.at(-1)).toEqual({ url: `${base}/catalog/products`, authorization: "Bearer may-admin" });
    const kept = unsavedForm<{ name: string }>("product:new", "9", ({ name }) => typeof name === "string");
    kept.save({ name: "Ghế mây" });
    expect(mine()).toContain("store:7:unsaved:9:product:new");
    expect(unsavedForm("product:new", "10", () => true).read()).toBeNull();
    kept.clear();
  });

  it("links to the storefront only when customers can visit it", async () => {
    visit("/admin/login"); await signIn();
    await screen.findByRole("heading", { level: 1, name: "Tổng quan" });
    expect(screen.queryByRole("link", { name: "Về cửa hàng" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Về cửa hàng" })).toBeNull();
    cleanup();
    profile = () => ({ data: { data: { storeId: "7", slug: "may-wear", name: "Mây", open: true } } });
    visit("/admin");
    expect(await screen.findByRole("link", { name: "Về cửa hàng", hidden: true })).toHaveAttribute("href", "/s/may-wear");
  });

  it("returns to the sign-in when the role has been taken away", async () => {
    visit("/admin/login"); await signIn();
    await screen.findByRole("heading", { level: 1, name: "Tổng quan" });
    refuseAll = true;
    fireEvent.click(within(screen.getByRole("complementary")).getByRole("button", { name: "Đơn hàng" }));
    expect(await screen.findByRole("heading", { name: "Đăng nhập quản trị" })).toBeVisible();
    expect(address()).toBe("/stores/7/admin/login");
    expect(document.title).toBe("Quản trị cửa hàng");
    expect(mine()).toEqual([]);
  });

  it("keeps the session when the shop cannot be read, and offers a retry", async () => {
    profile = () => ({ status: 503, data: { error: { code: "STORE_UNAVAILABLE" } } });
    visit("/admin/login"); await signIn();
    expect(await screen.findByRole("alert", { name: "Chưa mở được cửa hàng" })).toBeVisible();
    expect(mine()).toHaveLength(2);
    profile = () => ({ data: { data: { storeId: "7", slug: "may-wear", name: "Mây", open: false } } });
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Tổng quan" })).toBeVisible();
  });

  it("never shows a shop other than the one in the address", async () => {
    profile = () => ({ data: { data: { storeId: "8", slug: "nep", name: "Nếp", open: true } } });
    visit("/admin/login"); await signIn();
    expect(await screen.findByRole("alert", { name: "Chưa mở được cửa hàng" })).toBeVisible();
    expect(document.body).not.toHaveTextContent("Nếp");
  });

  it.each([
    ["SALES_STAFF", "Nhân viên bán hàng", "Đơn hàng", ["Tồn kho"]],
    ["INVENTORY_STAFF", "Nhân viên kho", "Tồn kho", ["Yêu cầu tồn kho", "Phiếu chuyển kho"]],
  ])("opens the work of %s, at the branch of the role only", async (code, label, home, others) => {
    role = code; scope = { type: "branch", branchId: "5" };
    visit("/admin/login"); await signIn();
    expect((await screen.findAllByRole("heading", { level: 1, name: home }))[0]).toBeVisible();
    expect(address()).toBe("/stores/7/admin");
    expect(screen.getByText(label)).toBeInTheDocument();
    const menu = within(within(screen.getByRole("complementary")).getByRole("navigation")).getAllByRole("button");
    expect(menu.map((item) => item.textContent)).toEqual([home, ...others]);
    for (const name of [...others, home]) {
      fireEvent.click(within(screen.getByRole("complementary")).getByRole("button", { name }));
      expect((await screen.findAllByRole("heading", { level: 1, name }))[0]).toBeVisible();
      await waitFor(() => expect(document.querySelector("[aria-busy='true']")).toBeNull());
    }
    expect(address()).toBe("/stores/7/admin");
    const paths = sent.map(({ url }) => url.slice(base.length));
    expect(paths).toContain("/inventory/5");
    expect(paths.includes("/orders")).toBe(code === "SALES_STAFF");
  }, 60_000);

  it("tells an employee without a screen so, and lets them sign out", async () => {
    role = "CUSTOMER_SUPPORT"; scope = { type: "branch", branchId: "5" };
    visit("/admin/login"); await signIn();
    expect(await screen.findByRole("alert", { name: "Vai trò của bạn chưa có màn hình quản trị" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Đăng xuất" }));
    expect(await screen.findByRole("heading", { name: "Đăng nhập quản trị" })).toBeVisible();
    expect(mine()).toEqual([]);
  });

  it.each(["", "/products", "/cart", "/studio", "/login"])("has no storefront page at '%s'", async (path) => {
    visit(path);
    expect(await screen.findByRole("heading", { name: "Đăng nhập quản trị" })).toBeVisible();
    expect(address()).toBe("/stores/7/admin/login");
    expect(sent).toEqual([]);
  });

  it.each([404, 403])("treats %i from the managed store endpoint as missing instead of a network retry loop", async (status) => {
    profile = () => ({ status, data: { error: { code: status === 404 ? "STORE_NOT_FOUND" : "FORBIDDEN" } } });
    visit("/admin/login"); await signIn();
    expect(await screen.findByRole("alert", { name: "Không tìm thấy cửa hàng" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Thử lại" })).toBeNull();
  });

  it("redirects /admin/stock-request to the stock-request tab for INVENTORY_STAFF", async () => {
    role = "INVENTORY_STAFF"; scope = { type: "branch", branchId: "5" };
    visit("/admin/stock-request");
    await signIn();
    expect((await screen.findAllByRole("heading", { level: 1, name: "Yêu cầu tồn kho" }))[0]).toBeVisible();
    expect(address()).toBe("/stores/7/admin?tab=stock-request");
  });

  it("redirects /admin/stock-request safely for STORE_OWNER and blocks CUSTOMER_SUPPORT with a sign-out path", async () => {
    role = "STORE_OWNER";
    visit("/admin/stock-request");
    await signIn();
    expect(await screen.findByRole("heading", { level: 1, name: "Tổng quan" })).toBeVisible();
    expect(address()).toBe("/stores/7/admin?tab=stock-request");

    cleanup(); act(() => { store.dispatch(logoutAdmin()); });
    role = "CUSTOMER_SUPPORT"; scope = { type: "branch", branchId: "5" };
    visit("/admin/stock-request");
    await signIn();
    expect(await screen.findByRole("alert", { name: "Vai trò của bạn chưa có màn hình quản trị" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Đăng xuất" })).toBeVisible();
  });
});
