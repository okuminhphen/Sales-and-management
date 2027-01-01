import { storeStudio } from "../../src/services/storeStudio";
import axios, { AxiosError, type InternalAxiosRequestConfig } from "axios";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { adminApi, customerApi } from "../../src/middlewares/axiosConfig";
import { continueOrderPayment } from "../../src/services/orderPaymentFlow";
import store from "../../src/store/store";
import { setUser } from "../../src/store/slices/userSlice";

const sid = "0d31b1c7-1642-4539-84d5-bc34b3bef790";
const jwt = (iat: number, id = sid) => "header." + btoa(JSON.stringify({ sid: id, iat, exp: iat + 900, startedAt: 100 })).replace(/=/g, "") + ".signature";
const old = jwt(100), fresh = jwt(800);
const response = (config: InternalAxiosRequestConfig, status = 200) => ({ config, status, statusText: "", headers: {}, data: {} });
const denied = (config: InternalAxiosRequestConfig) => new AxiosError("Expired", "ERR_BAD_REQUEST", config, undefined, response(config, 401));
const renewal = { data: { DT: { token: fresh } } };
const renew = () => vi.spyOn(axios, "post").mockResolvedValue(renewal);
vi.mock("../../src/services/paymentService", () => ({
  getOrderPaymentStatus: async () => {
    sessionStorage.setItem("token", fresh);
    return { data: { DT: { paymentStatus: "paid" } } };
  },
}));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2035-01-01"));
  sessionStorage.clear();
  store.dispatch(setUser({ userId: "21", userRole: { name: "CUSTOMER" }, token: old } as never));
});
afterEach(() => { vi.restoreAllMocks(); sessionStorage.clear(); vi.useRealTimers(); });

it("replays two 401s once with one renewal and keeps the original request options", async () => {
  const call = renew();
  for (const key of ["adminToken", "store:2:adminToken"]) sessionStorage.setItem(key, old);
  sessionStorage.setItem("store:2:adminInfo", JSON.stringify({ token: old, role: "STORE_OWNER" }));
  sessionStorage.setItem("store:3:adminToken", "other");
  const body = new FormData();
  body.append("title", "mẫu");
  const signal = new AbortController().signal;
  const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => {
    expect(config.data).toBe(body);
    expect(config.signal).toBe(signal);
    expect(config.timeout).toBe(45000);
    expect(config.headers.get("Idempotency-Key")).toBe("once");
    if (config.headers.get("Authorization") === "Bearer " + old) throw denied(config);
    expect(config.headers.get("Authorization")).toBe("Bearer " + fresh);
    expect(sessionStorage.getItem("token")).toBe(fresh);
    return response(config);
  });
  const send = () => customerApi.post("/orders", body, { adapter, signal, timeout: 45000, headers: { "Idempotency-Key": "once" } });
  await Promise.all([send(), send()]);
  expect(call).toHaveBeenCalledOnce();
  expect(adapter).toHaveBeenCalledTimes(4);
  expect(store.getState().user.currentUser?.token).toBe(fresh);
  for (const name of ["user", "store:2:adminInfo"]) expect(JSON.parse(sessionStorage.getItem(name)!).token).toBe(fresh);
  for (const name of ["adminToken", "store:2:adminToken"]) expect(sessionStorage.getItem(name)).toBe(fresh);
  expect(sessionStorage.getItem("store:3:adminToken")).toBe("other");
});

it("renews before sending after ten minutes measured from receipt, despite clock skew", async () => {
  const call = renew();
  const epoch = store.getState().user.sessionEpoch;
  vi.setSystemTime(Date.now() + 601000);
  const result = await customerApi.get("/profile", { adapter: async c => response(c) });
  expect(call).toHaveBeenCalledOnce();
  expect(result.config.headers.get("Authorization")).toBe("Bearer " + fresh);
  expect(store.getState().user.sessionEpoch).toBe(epoch);
});

it.each([null, "different-login"])("does not restore a session replaced by %s during renewal", async replacement => {
  const call = renew().mockImplementationOnce(async () => {
    if (replacement) sessionStorage.setItem("token", replacement);
    else sessionStorage.clear();
    return renewal;
  });
  const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => { throw denied(config); });
  await expect(customerApi.get("/profile", { adapter })).rejects.toBeDefined();
  expect(call).toHaveBeenCalledOnce();
  expect(adapter).toHaveBeenCalledOnce();
  expect(sessionStorage.getItem("token")).toBe(replacement);
});

it.each([503, 429, undefined])("preserves session and input on temporary failure %s", async status => {
  renew().mockRejectedValue({ response: status ? { status } : undefined });
  const adapter = vi.fn(async (c: InternalAxiosRequestConfig) => response(c));
  vi.setSystemTime(Date.now() + 610000);
  await customerApi.get("/profile", { adapter });
  vi.setSystemTime(Date.now() + 300000);
  await expect(customerApi.get("/profile", { adapter })).rejects.toThrow(/thử lại/i);
  expect(adapter).toHaveBeenCalledOnce();
  expect(sessionStorage.getItem("token")).toBe(old);
});

it("does not treat renewal while checking payment as a change of account", async () => {
  await expect(continueOrderPayment("1", "key", vi.fn(), () => true)).resolves.toEqual({ kind: "paid" });
});

it("renews the list session before opening a shop and writes the current credential", async () => {
  const call = renew();
  vi.setSystemTime(Date.now() + 16 * 60000);
  const profile = vi.spyOn(customerApi, "get").mockResolvedValue({ data: { DT: {
    accountId: "21", employeeId: null, customerId: "1", roles: [{ roleCode: "STORE_OWNER", scope: { type: "store", storeId: "2" } }],
  } } });
  await storeStudio.enter({ storeId: "2", slug: "sample" }, new AbortController().signal);
  expect(call).toHaveBeenCalledOnce();
  expect(profile.mock.calls[0][1]?.headers?.Authorization).toBe("Bearer " + fresh);
  expect(sessionStorage.getItem("store:2:adminToken")).toBe(fresh);
});

it("expires only the current scope when renewal is refused", async () => {
  renew().mockRejectedValue({ response: { status: 401 } });
  const receipt = "session:receipt:" + sid;
  const received = sessionStorage.getItem(receipt);
  expect(received).not.toBeNull();
  sessionStorage.setItem("store:2:adminToken", old);
  await expect(customerApi.get("/profile", { adapter: async c => { throw denied(c); } })).rejects.toBeDefined();
  expect(sessionStorage.getItem("token")).toBeNull();
  expect(sessionStorage.getItem("store:2:adminToken")).toBe(old);
  expect(sessionStorage.getItem(receipt)).toBe(received);
});

it("removes the receipt when the last copy expires, even with a different shop login", async () => {
  renew().mockRejectedValue({ response: { status: 401 } });
  const receipt = "session:receipt:" + sid;
  expect(sessionStorage.getItem(receipt)).not.toBeNull();
  sessionStorage.setItem("store:2:adminToken", jwt(200, "other"));
  sessionStorage.setItem("session:receipt:other", "123");
  await expect(customerApi.get("/profile", { adapter: async c => { throw denied(c); } })).rejects.toBeDefined();
  expect(sessionStorage.getItem(receipt)).toBeNull();
  expect(sessionStorage.getItem("session:receipt:other")).toBe("123");
});

it("rotates the administrator and user in Redux without clearing a shared cart", async () => {
  sessionStorage.setItem("adminToken", old);
  sessionStorage.setItem("adminInfo", JSON.stringify({ token: old }));
  store.dispatch({ type: "admin/login/pending", meta: { requestId: "renewal-login" } });
  store.dispatch({ type: "admin/login/fulfilled", meta: { requestId: "renewal-login" }, payload: { token: old, accountId: "21" } });
  const previousCart = store.getState().cart;
  const call = renew();
  vi.setSystemTime(Date.now() + 601000);
  await adminApi.get("/orders", { adapter: async c => response(c) });
  expect(call.mock.calls[0][0]).toMatch(/\/admin\/renew$/);
  expect(store.getState().admin.adminInfo?.token).toBe(fresh);
  expect(store.getState().admin.token).toBe(fresh);
  expect(store.getState().user.currentUser?.token).toBe(fresh);
  expect(store.getState().cart).toBe(previousCart);
});

it("never renews or clears on explicit credentials, sign-in, registration, logout or renewal", async () => {
  const call = renew();
  vi.setSystemTime(Date.now() + 901000);
  for (const url of ["/login", "/register", "/logout", "/renew", "/admin/renew", "/admin/login", "/profile"]) {
    await expect(customerApi.post(url, {}, {
      headers: url === "/profile" ? { Authorization: "Bearer private" } : {},
      adapter: async c => { throw denied(c); },
    })).rejects.toMatchObject({ response: { status: 401 } });
  }
  expect(call).not.toHaveBeenCalled();
  expect(sessionStorage.getItem("token")).toBe(old);
});

it("does not retry a second refusal or let a cancelled caller send after a shared refresh", async () => {
  const call = renew();
  const controller = new AbortController();
  const blocked = vi.fn(async (config: InternalAxiosRequestConfig) => {
    controller.abort();
    throw denied(config);
  });
  await expect(customerApi.get("/profile", { signal: controller.signal, adapter: blocked })).rejects.toBeDefined();
  expect(blocked).toHaveBeenCalledOnce();
  const refused = vi.fn(async (c: InternalAxiosRequestConfig) => { throw denied(c); });
  await expect(customerApi.get("/profile", { adapter: refused })).rejects.toBeDefined();
  expect(refused).toHaveBeenCalledTimes(2);
  expect(call).toHaveBeenCalledOnce();
});
