import { AxiosError, type AxiosAdapter, type AxiosInstance, type InternalAxiosRequestConfig } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as apiClients from "../../src/middlewares/axiosConfig";

type Scope = "customer" | "admin";
const clients = apiClients as unknown as Record<string, AxiosInstance>;
// The fallback lets the pre-fix implementation fail on observable identity behavior,
// rather than failing to import named exports that do not exist yet.
const clientFor = (scope: Scope) => clients[`${scope}Api`] ?? apiClients.default;
const success: AxiosAdapter = async (config) => ({
  config, data: {}, status: 200, statusText: "OK", headers: {},
});

async function capture(client: AxiosInstance, authorization?: string) {
  let outgoing: InternalAxiosRequestConfig | undefined;
  await client.get("/boundary-probe", {
    ...(authorization ? { headers: { Authorization: authorization } } : {}),
    adapter: async (config) => {
      outgoing = config;
      return success(config);
    },
  });
  expect(outgoing).toBeDefined();
  return outgoing!;
}

function seedBothSessions() {
  sessionStorage.setItem("token", "customer-old");
  sessionStorage.setItem("user", JSON.stringify({ token: "customer-old", userId: "17" }));
  sessionStorage.setItem("role", "CUSTOMER");
  sessionStorage.setItem("userId", "17");
  sessionStorage.setItem("adminToken", "admin-old");
  sessionStorage.setItem("adminInfo", JSON.stringify({ token: "admin-old", accountId: "29" }));
  sessionStorage.setItem("unrelated-preference", "keep-me");
}

function unauthorized(config: InternalAxiosRequestConfig) {
  return new AxiosError("Unauthorized", "ERR_BAD_REQUEST", config, undefined, {
    config, data: { message: "Unauthorized" }, status: 401,
    statusText: "Unauthorized", headers: {},
  });
}

describe("API customer/admin session boundary", () => {
  it("captures identity when the request is issued before a later sign-in changes storage", async () => {
    seedBothSessions();
    let authorization: unknown;
    const request = clientFor("customer").get("/boundary-probe", { adapter: async config => {
      authorization = config.headers.get("Authorization"); return success(config);
    } });
    sessionStorage.setItem("token", "new-login");
    await request;
    expect(authorization).toBe("Bearer customer-old");
  });
  beforeEach(() => {
    sessionStorage.clear();
    window.history.replaceState({}, "", "/");
  });
  afterEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
    window.history.replaceState({}, "", "/");
  });

  it("sends each explicit client's own token even when both sessions exist", async () => {
    seedBothSessions();
    window.history.replaceState({}, "", "/admin/dashboard");
    const customer = await capture(clientFor("customer"));
    window.history.replaceState({}, "", "/products");
    const admin = await capture(clientFor("admin"));

    expect(customer.headers.get("Authorization")).toBe("Bearer customer-old");
    expect(admin.headers.get("Authorization")).toBe("Bearer admin-old");
    expect(clients.customerApi).toBeDefined();
    expect(clients.adminApi).toBeDefined();
    for (const request of [customer, admin]) {
      expect(request.timeout).toBeGreaterThan(0);
      expect(request.timeout).toBeLessThanOrEqual(30_000);
    }
  });

  it("never borrows the other session's token when its own session is absent", async () => {
    sessionStorage.setItem("adminToken", "admin-only");
    const customer = await capture(clientFor("customer"));
    sessionStorage.removeItem("adminToken");
    sessionStorage.setItem("token", "customer-only");
    const admin = await capture(clientFor("admin"));

    expect(customer.headers.has("Authorization")).toBe(false);
    expect(admin.headers.has("Authorization")).toBe(false);
  });

  it("uses the current route for legacy default-client calls", async () => {
    seedBothSessions();
    window.history.replaceState({}, "", "/account");
    const customer = await capture(apiClients.default);
    window.history.replaceState({}, "", "/admin/dashboard");
    const admin = await capture(apiClients.default);

    expect(customer.headers.get("Authorization")).toBe("Bearer customer-old");
    expect(admin.headers.get("Authorization")).toBe("Bearer admin-old");
  });

  it("preserves an explicit Authorization header", async () => {
    seedBothSessions();
    const outgoing = await capture(clientFor("customer"), "Bearer explicit-token");
    expect(outgoing.headers.get("Authorization")).toBe("Bearer explicit-token");
  });

  it.each(["customer", "admin"] as const)(
    "clears only the %s session on its matching 401 and notifies the app",
    async (scope) => {
      seedBothSessions();
      const expired = vi.fn();
      window.addEventListener("sales:session-expired", expired);
      try {
        await expect(clientFor(scope).get("/private", {
          adapter: async (config) => { throw unauthorized(config); },
        })).rejects.toMatchObject({ response: { status: 401 } });

        const removed = scope === "customer"
          ? ["token", "user", "role", "userId"] : ["adminToken", "adminInfo"];
        for (const key of removed) expect(sessionStorage.getItem(key)).toBeNull();
        expect(sessionStorage.getItem(scope === "customer" ? "adminToken" : "token"))
          .toBe(scope === "customer" ? "admin-old" : "customer-old");
        expect(sessionStorage.getItem("unrelated-preference")).toBe("keep-me");
        expect(expired).toHaveBeenCalledTimes(1);
        expect((expired.mock.calls[0][0] as CustomEvent).detail).toEqual({ scope });
      } finally {
        window.removeEventListener("sales:session-expired", expired);
      }
    },
  );

  it("keeps a newer login when an older in-flight request returns 401", async () => {
    seedBothSessions();
    let rejectRequest!: (reason: AxiosError) => void;
    let started!: (config: InternalAxiosRequestConfig) => void;
    const requestStarted = new Promise<InternalAxiosRequestConfig>((resolve) => { started = resolve; });
    const expired = vi.fn();
    window.addEventListener("sales:session-expired", expired);
    try {
      const outcome = clientFor("customer").get("/private", {
        adapter: (config) => new Promise((_, reject) => {
          rejectRequest = reject;
          started(config);
        }),
      }).catch((error: AxiosError) => error);
      const outgoing = await requestStarted;
      sessionStorage.setItem("token", "customer-new");
      sessionStorage.setItem("user", JSON.stringify({ token: "customer-new", userId: "18" }));
      rejectRequest(unauthorized(outgoing));
      expect(await outcome).toBeInstanceOf(AxiosError);
      expect(outgoing.headers.get("Authorization")).toBe("Bearer customer-old");
      expect(sessionStorage.getItem("token")).toBe("customer-new");
      expect(JSON.parse(sessionStorage.getItem("user")!).userId).toBe("18");
      expect(sessionStorage.getItem("adminToken")).toBe("admin-old");
      expect(expired).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener("sales:session-expired", expired);
    }
  });
});
