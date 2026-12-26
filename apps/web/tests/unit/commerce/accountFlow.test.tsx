import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { AxiosError, type InternalAxiosRequestConfig } from "axios";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import AccountPage from "../../../src/pages/AccountPage/AccountPage";
import userReducer, { setUser } from "../../../src/store/slices/userSlice";
import { customerApi } from "../../../src/middlewares/axiosConfig";
import type { UserSession } from "../../../src/types/auth";

const originalAdapter = customerApi.defaults.adapter;
const session = { userId: "7", customerId: "7", accountId: "9", token: "account-test-token", email: "customer@example.com", userRole: { name: "CUSTOMER" } } as UserSession;
let profile: { userId: string; accountId: string; username: string | null; fullname: string | null; phone: string | null; email: string };
let requests: InternalAxiosRequestConfig[];
const response = (config: InternalAxiosRequestConfig, DT: unknown = null) => ({ config, data: { EC: 0, EM: "OK", DT }, status: 200, statusText: "OK", headers: {} });
const failure = (config: InternalAxiosRequestConfig, status: number, EM: string) => new AxiosError(EM, "ERR_BAD_RESPONSE", config, undefined, {
  config, data: { EC: 1, EM, DT: null }, status, statusText: "Error", headers: {},
});
const renderAccount = () => {
  const store = configureStore({ reducer: { user: userReducer } });
  store.dispatch(setUser(session));
  sessionStorage.setItem("token", session.token);
  const view = render(<Provider store={store}><MemoryRouter initialEntries={["/user-account/7"]}><Routes><Route path="/user-account/:userId" element={<AccountPage />} /></Routes></MemoryRouter></Provider>);
  return { ...view, store };
};
const submitPassword = () => {
  fireEvent.change(screen.getByLabelText("Mật khẩu hiện tại"), { target: { value: "old-password" } });
  fireEvent.change(screen.getByLabelText("Mật khẩu mới"), { target: { value: "new-password" } });
  fireEvent.change(screen.getByLabelText("Xác nhận mật khẩu mới"), { target: { value: "new-password" } });
  fireEvent.click(screen.getByRole("button", { name: "Cập nhật mật khẩu" }));
};

describe("AccountPage through real Redux, services and Axios", () => {
  beforeEach(() => {
    sessionStorage.clear(); requests = [];
    profile = { userId: "7", accountId: "9", username: "customer", fullname: null, phone: null, email: "customer@example.com" };
    customerApi.defaults.adapter = async config => {
      requests.push(config);
      if (config.method === "put" && config.url === "/user/update/7") Object.assign(profile, JSON.parse(config.data));
      return response(config, profile);
    };
  });
  afterEach(() => { customerApi.defaults.adapter = originalAdapter; sessionStorage.clear(); });

  it("persists only the changed field, keeps nullable data and auth claims, then reloads from the API", async () => {
    const first = renderAccount();
    await screen.findByDisplayValue("customer@example.com");
    fireEvent.change(screen.getByLabelText("Họ và tên"), { target: { value: " Nguyễn An " } });
    fireEvent.click(screen.getByRole("button", { name: "Lưu thông tin" }));
    await screen.findByText("Thông tin cá nhân đã được cập nhật.");
    const writes = requests.filter(config => config.method === "put");
    expect(writes).toHaveLength(1);
    expect(JSON.parse(writes[0].data)).toEqual({ fullname: "Nguyễn An" });
    expect(first.store.getState().user.currentUser).toMatchObject({ token: session.token, userRole: { name: "CUSTOMER" }, fullname: "Nguyễn An", phone: null });
    expect(JSON.parse(sessionStorage.getItem("user")!)).toMatchObject({ fullname: "Nguyễn An", token: session.token });
    first.unmount();
    renderAccount();
    expect(await screen.findByDisplayValue("Nguyễn An")).toBeVisible();
    expect(screen.getByLabelText("Số điện thoại")).toHaveValue("");
  });

  it.each([
    [400, "Current password is incorrect", "Mật khẩu hiện tại không đúng."],
    [409, "Password changed concurrently or is unchanged", "Mật khẩu đã thay đổi hoặc trùng với mật khẩu mới."],
    [503, "Password service unavailable", "Tạm thời không thể đổi mật khẩu."],
  ] as const)("shows real HTTP %i password failures without losing inputs", async (status, message, translated) => {
    customerApi.defaults.adapter = async config => {
      if (config.method === "put") throw failure(config, status, message);
      return response(config, profile);
    };
    renderAccount();
    await screen.findByDisplayValue("customer@example.com");
    submitPassword();
    expect(await screen.findByRole("alert")).toHaveTextContent(translated);
    expect(screen.getByLabelText("Mật khẩu mới")).toHaveValue("new-password");
    expect(screen.getByRole("button", { name: "Cập nhật mật khẩu" })).toBeEnabled();
  });

  it("can retry a network failure and clears credentials only after a successful response", async () => {
    let attempts = 0;
    customerApi.defaults.adapter = async config => {
      if (config.method === "put" && attempts++ === 0) throw new AxiosError("Network error", "ERR_NETWORK", config);
      return response(config, config.method === "get" ? profile : null);
    };
    renderAccount();
    await screen.findByDisplayValue("customer@example.com");
    submitPassword();
    expect(await screen.findByRole("alert")).toHaveTextContent("Lỗi khi cập nhật mật khẩu");
    fireEvent.click(screen.getByRole("button", { name: "Cập nhật mật khẩu" }));
    await waitFor(() => expect(screen.getByLabelText("Mật khẩu hiện tại")).toHaveValue(""));
    expect(screen.getByLabelText("Mật khẩu mới")).toHaveValue("");
    expect(attempts).toBe(2);
  });
});
