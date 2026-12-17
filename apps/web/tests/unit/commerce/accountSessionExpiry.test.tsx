import { render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { AxiosError } from "axios";
import { afterEach, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import App from "../../../src/App";
import store from "../../../src/store/store";
import { logout, setUser } from "../../../src/store/slices/userSlice";
import { customerApi } from "../../../src/middlewares/axiosConfig";
import type { UserSession } from "../../../src/types/auth";

vi.mock("../../../src/components/ChatBot/Bot", () => ({ default: () => null }));
vi.mock("../../../src/components/ChatRealTime/ChatRealTime", () => ({ default: () => null }));
vi.mock("../../../src/providers/RouteScopedRecaptchaProvider", () => ({ RouteScopedRecaptchaProvider: ({ children }: { children: ReactNode }) => children }));
vi.mock("../../../src/components/Login/Login", () => ({ default: () => <h1>Đăng nhập lại</h1> }));
const original = customerApi.defaults.adapter;
afterEach(() => {
  customerApi.defaults.adapter = original;
  store.dispatch(logout());
  sessionStorage.clear();
  window.history.replaceState({}, "", "/");
});

it("clears an expired account session and redirects through the real App and protected route", async () => {
  window.history.replaceState({}, "", "/user-account/7");
  store.dispatch(setUser({ userId: "7", customerId: "7", accountId: "9", email: "customer@example.test", token: "expired-token", userRole: { name: "CUSTOMER" } } as UserSession));
  sessionStorage.setItem("token", "expired-token");
  customerApi.defaults.adapter = async config => {
    if (config.url === "/user/7") throw new AxiosError("Expired", "ERR_BAD_REQUEST", config, undefined, { config, data: { EC: 3, EM: "Authentication required", DT: null }, status: 401, statusText: "Unauthorized", headers: {} });
    return { config, data: { EC: 0, DT: [], pagination: { page: 1, limit: 100, totalItems: 0, totalPages: 0 } }, status: 200, statusText: "OK", headers: {} };
  };
  render(<Provider store={store}><App /></Provider>);
  expect(await screen.findByRole("heading", { name: "Đăng nhập lại" })).toBeVisible();
  await waitFor(() => expect(store.getState().user.isAuthenticated).toBe(false));
  expect(store.getState().user.currentUser).toBeNull();
  expect(sessionStorage.getItem("token")).toBeNull();
  expect(window.location.pathname).toBe("/login");
});
