import { act, cleanup, configure, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const socket = vi.hoisted(() => ({ io: vi.fn(() => ({ active: true, connect: vi.fn(), disconnect: vi.fn(), emit: vi.fn(), on: vi.fn(), off: vi.fn() })) }));
vi.mock("socket.io-client", () => ({ io: socket.io }));
import App from "../../../src/App";
import sharedApi, { adminApi, customerApi } from "../../../src/middlewares/axiosConfig";
import store from "../../../src/store/store";
import { loginAdmin, logoutAdmin } from "../../../src/store/slices/adminSlice";
import { setUser } from "../../../src/store/slices/userSlice";
import type { UserSession } from "../../../src/types/auth";

// The pages load on demand, and the first load of each one is slow while other test files run beside this one.
configure({ asyncUtilTimeout: 10_000 });

const urls: string[] = [];
afterEach(cleanup);
beforeEach(() => {
  urls.length = 0;
  for (const client of [sharedApi, customerApi, adminApi]) client.defaults.adapter = async (config) => {
    urls.push(`${config.baseURL}${config.url}`);
    return { config, data: { EC: 0, DT: [], pagination: { page: 1, limit: 100, totalItems: 0, totalPages: 0 } }, status: 200, statusText: "OK", headers: {} };
  };
});

it("opens an old link at once, with the old calls, session keys and pages", async () => {
  document.title = "HappyShop";
  window.history.replaceState({}, "", "/about");
  act(() => { store.dispatch(setUser({ userId: "7", customerId: "7", accountId: "9", email: "lan@example.test", token: "old-token",
    userRole: { name: "CUSTOMER" } } as UserSession)); });
  render(<Provider store={store}><App /></Provider>);
  expect(await screen.findByRole("link", { name: "HappyShop — Trang chủ" })).toHaveAttribute("href", "/");
  expect(screen.getAllByRole("link", { name: "Liên hệ" })[0]).toHaveAttribute("href", "/contact");
  await waitFor(() => expect(socket.io).toHaveBeenCalled());
  // An API from before shop addresses still accepts this connection.
  expect(socket.io.mock.lastCall).toMatchObject([expect.any(String), { auth: { token: "old-token" } }]);
  expect(JSON.stringify(socket.io.mock.lastCall)).not.toContain("storeId");
  expect(sessionStorage.getItem("token")).toBe("old-token");
  expect(document.title).toBe("HappyShop");
  await waitFor(() => expect(urls.length).toBeGreaterThan(0));
  expect(urls.filter((url) => url.includes("/shops"))).toEqual([]);
});

it("keeps the old back office, with its old calls and session keys", async () => {
  sharedApi.defaults.adapter = async (config) => {
    urls.push(`${config.baseURL}${config.url}`);
    return { config, status: 200, statusText: "OK", headers: {}, data: { EC: 0, DT: { token: "admin-token", accountId: "9", adminId: "9",
      employeeId: null, role: "SUPER_ADMIN", roleGrants: [{ roleCode: "SUPER_ADMIN", scope: { type: "global" } }] } } };
  };
  window.history.replaceState({}, "", "/admin/login");
  await act(async () => { await store.dispatch(loginAdmin({ username: "admin", password: "secret" })); });
  expect(urls).toEqual(["/api/v1/admin/login"]);
  expect(sessionStorage.getItem("adminToken")).toBe("admin-token");
  sharedApi.defaults.adapter = adminApi.defaults.adapter;
  render(<Provider store={store}><App /></Provider>);
  expect(await screen.findByText("/s/happyshop")).toBeVisible();
  expect(screen.queryByRole("link", { name: "Đổi cửa hàng", hidden: true })).toBeNull();
  expect(window.location.pathname).toBe("/admin");
  expect(screen.getByRole("button", { name: "Vai trò và quyền" })).toBeVisible();
  await waitFor(() => expect(urls).toContain("/api/v1/orders"));
  expect(urls.filter((url) => url.includes("/stores") || url.includes("/shops"))).toEqual([]);
  expect(document.title).toBe("HappyShop");
  act(() => { store.dispatch(logoutAdmin()); });
  expect(sessionStorage.getItem("adminToken")).toBeNull();
});

it("mô tả cách mua hàng khi đã xác định được HappyShop", () => {
  const meta = document.createElement("meta");
  meta.name = "description";
  document.head.append(meta);
  try {
    window.history.replaceState({}, "", "/");
    render(<Provider store={store}><App /></Provider>);
    expect(document.title).toContain("HappyShop");
    expect(meta.content).toMatch(/HappyShop.*đặt hàng.*nhận tại cửa hàng/i);
  } finally {
    meta.remove();
  }
});
