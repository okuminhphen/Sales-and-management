import { act, cleanup, configure, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, type AxiosAdapter } from "axios";
import { StrictMode } from "react";
import { Provider } from "react-redux";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

// The back office of shop 7, entered from the list: the session was written before this page loaded.
vi.hoisted(() => {
  vi.stubEnv("VITE_STORE_STUDIO_ENABLED", "true");
  window.history.replaceState({}, "", "/stores/7/admin");
});
vi.mock("socket.io-client", () => ({ io: vi.fn() }));
import App from "../../../src/App";
import sharedApi, { adminApi, customerApi } from "../../../src/middlewares/axiosConfig";
import { loginAdmin, logoutAdmin } from "../../../src/store/slices/adminSlice";
import store from "../../../src/store/store";

configure({ asyncUtilTimeout: 10_000 });

const base = "/api/v1/stores/7";
let role: string;
let refuseAll: boolean;
const adapter: AxiosAdapter = async (config) => {
  const url = `${config.baseURL}${config.url}`;
  const reply = (data: unknown, status = 200) => {
    const response = { config, data, status, statusText: "", headers: {} };
    if (status !== 200) throw new AxiosError("Refused", "ERR_BAD_REQUEST", config, undefined, response);
    return response;
  };
  if (refuseAll) return reply({ error: { code: "UNAUTHENTICATED" } }, 401);
  const scope = role === "SUPER_ADMIN" ? { type: "global" } : role === "STORE_OWNER" ? { type: "store", storeId: "7" } : { type: "branch", branchId: "5" };
  if (url === `${base}/admin/login`) {
    return reply({ EC: 0, EM: "ok", DT: { token: "may-admin", accountId: "9", adminId: "9", employeeId: null, role, roleGrants: [{ roleCode: role, scope }] } });
  }
  if (url === base) return reply({ data: { storeId: "7", slug: "may-wear", name: "Mây", open: false } });
  return reply({ EC: 0, DT: [], pagination: { page: 1, limit: 100, totalItems: 0, totalPages: 0 } });
};
const visit = (path: string) => {
  window.history.replaceState({}, "", `/stores/7${path}`);
  return render(<StrictMode><Provider store={store}><App /></Provider></StrictMode>);
};
const signIn = async () => {
  fireEvent.change(await screen.findByLabelText(/^Tên đăng nhập/), { target: { value: "minh@example.test" } });
  fireEvent.change(screen.getByLabelText("Mật khẩu"), { target: { value: "secret" } });
  fireEvent.click(screen.getByRole("button", { name: "Đăng nhập" }));
};
const enter = async () => { await act(async () => { await store.dispatch(loginAdmin({ username: "minh", password: "secret" })); }); };
const address = () => window.location.pathname + window.location.search;
const screenNamed = async (name: string) => (await screen.findAllByRole("heading", { level: 1, name }))[0];

beforeEach(() => {
  role = "STORE_OWNER"; refuseAll = false;
  for (const client of [sharedApi, customerApi, adminApi]) client.defaults.adapter = adapter;
});
afterEach(() => { cleanup(); act(() => { store.dispatch(logoutAdmin()); }); sessionStorage.clear(); });

it("shows the name and address of the shop on every screen, and the way to another shop", async () => {
  await enter();
  visit("/admin");
  await screenNamed("Tổng quan");
  for (const name of ["Đơn hàng", "Sản phẩm", "Tổng quan"]) {
    fireEvent.click(within(screen.getByRole("complementary")).getByRole("button", { name }));
    expect(await screenNamed(name)).toBeVisible();
    const top = within(screen.getAllByRole("banner")[0]);
    expect(top.getByText("Mây")).toBeVisible();
    expect(top.getByText("/s/may-wear")).toBeVisible();
    expect(top.getByRole("link", { name: "Đổi cửa hàng", hidden: true })).toHaveAttribute("href", "/studio");
  }
}, 60_000);

it("has no list to offer to the platform admin", async () => {
  role = "SUPER_ADMIN";
  await enter();
  visit("/admin");
  await screenNamed("Tổng quan");
  expect(screen.queryByRole("link", { name: "Đổi cửa hàng", hidden: true })).toBeNull();
});

it("continues at the screen of the link after the sign-in", async () => {
  visit("/admin?tab=orders");
  await signIn();
  expect(await screenNamed("Đơn hàng")).toBeVisible();
  expect(address()).toBe("/stores/7/admin?tab=orders");
}, 60_000);

it("opens the first screen of a role that may not use the one in the link", async () => {
  role = "INVENTORY_STAFF";
  visit("/admin?tab=orders");
  await signIn();
  expect(await screenNamed("Tồn kho")).toBeVisible();
}, 60_000);

it("says why the work stopped and leads back to the list and to the same screen", async () => {
  await enter();
  visit("/admin?tab=products");
  await screenNamed("Sản phẩm");
  refuseAll = true;
  await act(async () => { await adminApi.get("/category/read").catch(() => undefined); });
  expect(await screen.findByText("Phiên đã kết thúc hoặc quyền của bạn đã thay đổi. Hãy đăng nhập lại.")).toHaveAttribute("role", "alert");
  expect(address()).toBe("/stores/7/admin/login");
  expect(screen.getByRole("link", { name: "Chọn cửa hàng khác" })).toHaveAttribute("href", "/studio");
  refuseAll = false;
  await signIn();
  expect(await screenNamed("Sản phẩm")).toBeVisible();
  expect(address()).toBe("/stores/7/admin?tab=products");
}, 60_000);

const inTab = () => Object.fromEntries(Object.entries(sessionStorage).filter(([key]) => /token$/i.test(key)));

it("ends only this shop when it takes the role away", async () => {
  await enter();
  sessionStorage.setItem("token", "may-admin");
  visit("/admin");
  await screenNamed("Tổng quan");
  refuseAll = true;
  await act(async () => { await adminApi.get("/category/read").catch(() => undefined); });
  await screen.findByRole("heading", { name: "Đăng nhập quản trị" });
  expect(inTab()).toEqual({ token: "may-admin" });
});

it("signs out of everything that was opened with the same sign-in, and gives no reason", async () => {
  await enter();
  for (const [key, value] of [["token", "may-admin"], ["user", "{}"], ["store:9:adminToken", "may-admin"], ["store:9:adminInfo", "{}"],
    ["adminToken", "may-admin"], ["adminInfo", "{}"], ["store:8:adminToken", "volt-own"], ["store:8:adminInfo", "{}"], ["shop:nep:token", "nep-own"]]) sessionStorage.setItem(key, value);
  visit("/admin");
  await screenNamed("Tổng quan");
  fireEvent.click(screen.getByRole("button", { name: "Đăng xuất", hidden: true }));
  expect(await screen.findByRole("heading", { name: "Đăng nhập quản trị" })).toBeVisible();
  await waitFor(() => expect(address()).toBe("/stores/7/admin/login"));
  expect(screen.queryByRole("alert")).toBeNull();
  expect(Object.keys(sessionStorage).sort()).toEqual(["shop:nep:token", "store:8:adminInfo", "store:8:adminToken"]);
});
