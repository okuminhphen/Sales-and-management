import { act, cleanup, configure, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AxiosError, type AxiosAdapter } from "axios";
import { Provider } from "react-redux";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.hoisted(() => vi.stubEnv("VITE_STORE_STUDIO_ENABLED", "true"));
vi.mock("socket.io-client", () => ({ io: vi.fn() }));
import App from "../../../src/App";
import sharedApi, { adminApi, customerApi } from "../../../src/middlewares/axiosConfig";
import { storeStudio } from "../../../src/services/storeStudio";
import store from "../../../src/store/store";
import { loginAdmin, logoutAdmin } from "../../../src/store/slices/adminSlice";
import { logout } from "../../../src/store/slices/userSlice";

// The pages load on demand, and the first load of each one is slow while other test files run beside this one.
configure({ asyncUtilTimeout: 10_000 });

/** Accounts by email. The token names the account, and only a listed token is still valid. */
const accounts: Record<string, string> = { "ha@example.test": "9", "an@example.test": "10" };
const valid = new Set<string>();
let signIns = 0;
let created: { name: string; slug: string }[] = [];
const adapter: AxiosAdapter = async (config) => {
  const path = config.url!;
  const body = config.data ? JSON.parse(config.data as string) as Record<string, string> : {};
  const token = String(config.headers.get("Authorization") ?? "").replace("Bearer ", "");
  const reply = (data: unknown, status = 200) => {
    const response = { config, data, status, statusText: "", headers: {} };
    if (status >= 400) throw new AxiosError("Refused", "ERR_BAD_REQUEST", config, undefined, response);
    return response;
  };
  if (path === "/login") {
    const accountId = accounts[body.emailOrPhone];
    const issued = `${accountId}-${++signIns}`;
    valid.add(issued);
    return reply({ EC: 0, EM: "ok", DT: { token: issued, accountId, customerId: `2${accountId}`, userId: `2${accountId}`,
      email: body.emailOrPhone, userRole: { name: "CUSTOMER" } } });
  }
  if (path === "/me/stores" || path === "/industries" || path === "/stores" || path.endsWith("/storefront")) {
    if (!valid.has(token)) return reply({ error: { code: "UNAUTHENTICATED" } }, 401);
  }
  if (path === "/me/stores") return reply({ data: [] });
  if (path === "/industries") return reply({ data: [{ code: "general", label: "Cửa hàng tổng hợp", categories: ["Giày dép"] }] });
  if (path === "/stores") { created.push(body as { name: string; slug: string }); return reply({ data: { storeId: "42", slug: body.slug, draftRevisionId: "57", version: "1" } }, 201); }
  if (path === "/stores/42/storefront") {
    return reply({ data: { storeId: "42", industryCode: "general", name: created[0]?.name ?? "Góc Phố", slug: "goc-pho", status: "active", categories: [],
      draftRevisionId: "57", version: "1", config: { schemaVersion: 1, layout: "hero", palette: "green", headline: "Góc của bạn" } } });
  }
  if (/^\/stores\/[1-9]\d*\/storefront$/.test(path)) return reply({ error: { code: "STORE_NOT_FOUND" } }, 404);
  if (path.endsWith("/storefront")) return reply({ error: { code: "INVALID_STUDIO_INPUT" } }, 400);
  return reply({ EC: 0, DT: [], pagination: { page: 1, limit: 100, totalItems: 0, totalPages: 0 } });
};
const visit = (path: string) => {
  window.history.replaceState({}, "", path);
  return render(<Provider store={store}><App /></Provider>);
};
const signIn = async (email = "ha@example.test") => {
  fireEvent.change(await screen.findByLabelText("Email hoặc số điện thoại"), { target: { value: email } });
  fireEvent.change(screen.getByLabelText("Mật khẩu"), { target: { value: "secret" } });
  fireEvent.click(screen.getByRole("button", { name: "Đăng nhập" }));
};
const address = () => window.location.pathname;
const chooser = () => screen.findByRole("heading", { level: 1, name: "Cửa hàng của tôi" });
const create = () => fireEvent.click(screen.getByRole("button", { name: "Tạo bản nháp" }));

beforeEach(() => {
  created = []; valid.clear();
  for (const client of [sharedApi, customerApi, adminApi]) client.defaults.adapter = adapter;
});
afterEach(() => { cleanup(); act(() => { store.dispatch(logout()); }); sessionStorage.clear(); });

it("comes back to the list, or to one draft, after the sign-in", async () => {
  visit("/studio");
  expect(await screen.findByText("Đăng nhập để tiếp tục với cửa hàng của bạn.")).toBeVisible();
  expect(address()).toBe("/login");
  await signIn();
  await chooser();
  expect(address()).toBe("/studio");
  cleanup(); act(() => { store.dispatch(logout()); });
  visit("/studio/42");
  await signIn();
  expect(await screen.findByRole("heading", { level: 1, name: "Góc Phố" })).toBeVisible();
  expect(address()).toBe("/studio/42");
}, 60_000);

it("continues a form that was interrupted by the end of the session", async () => {
  visit("/studio");
  await signIn(); await chooser();
  fireEvent.click(screen.getByRole("radio", { name: "Cửa hàng tổng hợp" }));
  fireEvent.change(screen.getByLabelText("Tên cửa hàng"), { target: { value: "Góc Phố" } });
  fireEvent.change(screen.getByLabelText("Địa chỉ dự kiến"), { target: { value: "goc-pho-q1" } });
  valid.clear();
  create();
  await waitFor(() => expect(address()).toBe("/login"));
  expect(created).toEqual([]);

  // Someone else signs in on this device first.
  await signIn("an@example.test"); await chooser();
  expect(screen.getByLabelText("Tên cửa hàng")).toHaveValue("");
  act(() => { store.dispatch(logout()); });
  await signIn(); await chooser();
  expect(screen.getByLabelText("Tên cửa hàng")).toHaveValue("Góc Phố");
  create();
  await waitFor(() => expect(address()).toBe("/studio/42"));
  expect(created).toEqual([{ name: "Góc Phố", slug: "goc-pho-q1", industryCode: "general" }]);
}, 60_000);

it("ends the shops opened from the list together with the sign-in, whichever side signs out", async () => {
  const signedIn = () => [store.getState().user.isAuthenticated, store.getState().admin.isAuthenticated];
  const openShops = (token: string) => {
    for (const key of ["", "store:7:"]) { sessionStorage.setItem(`${key}adminToken`, token); sessionStorage.setItem(`${key}adminInfo`, "{}"); }
    act(() => { store.dispatch(loginAdmin.fulfilled({ token, accountId: "9" } as never, "", { username: "", password: "" })); });
  };
  visit("/studio");
  for (const end of [logout(), logoutAdmin()]) {
    await signIn(); await chooser();
    openShops(sessionStorage.getItem("token")!);
    sessionStorage.setItem("store:8:adminToken", "volt-own");
    act(() => { store.dispatch(end); });
    expect(signedIn()).toEqual([false, false]);
    expect(Object.keys(sessionStorage).filter((key) => key !== "store:8:adminToken")).toEqual([]);
  }
  // A back office with a sign-in of its own stays, and so does the list when that one ends.
  await signIn(); await chooser();
  openShops("own");
  act(() => { store.dispatch(logout()); });
  expect(signedIn()).toEqual([false, true]);
  await signIn(); await chooser();
  act(() => { store.dispatch(logoutAdmin()); });
  expect(signedIn()).toEqual([true, false]);
}, 60_000);

it.each(["/studio/43", "/studio/abc", "/studio/0"])("never opens another shop for %s", async (path) => {
  const read = vi.spyOn(storeStudio, "read");
  visit("/studio");
  await signIn(); await chooser(); cleanup();
  visit(path);
  expect(await screen.findByRole("alert", { name: "Không tìm thấy cửa hàng" })).toBeVisible();
  expect(address()).toBe(path);
  expect(read.mock.calls.every(([id]) => id === path.split("/")[2])).toBe(true);
  fireEvent.click(screen.getByRole("link", { name: "Về danh sách cửa hàng" }));
  await chooser();
  expect(address()).toBe("/studio");
}, 60_000);
