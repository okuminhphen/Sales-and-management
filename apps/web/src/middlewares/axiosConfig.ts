import axios, { type InternalAxiosRequestConfig } from "axios";
import { API_BASE_URL } from "../config/constants";
import { adminApiPath, previewStoreId, shopApiPath, shopBase, shopKey } from "../config/shop";

type SessionScope = "customer" | "admin";
type SessionRequest = InternalAxiosRequestConfig & { salesSession?: { scope: SessionScope; token: string } };
const tokenKey = (scope: SessionScope) => shopKey(scope === "admin" ? "adminToken" : "token");
const currentScope = (): SessionScope => window.location.pathname.startsWith(`${shopBase}/admin`) ? "admin" : "customer";

function createSessionClient(scopeOf: () => SessionScope, baseURL = API_BASE_URL + shopApiPath) {
  const client = axios.create({ baseURL, withCredentials: true, timeout: 15_000 });
  client.interceptors.request.use((config: SessionRequest) => {
    const scope = scopeOf();
    // A preview is opened by the studio of this tab and only borrows its session, so it never ends it either.
    const token = sessionStorage.getItem(previewStoreId !== null ? "token" : tokenKey(scope));
    // Explicit credentials are not a browser session and must remain untouched.
    if (token && !config.headers.has("Authorization")) {
      config.headers.set("Authorization", `Bearer ${token}`);
      if (previewStoreId === null) config.salesSession = { scope, token };
    }
    return config;
  }, undefined, { synchronous: true });
  client.interceptors.response.use(response => response, (error: unknown) => {
    if (axios.isAxiosError(error) && error.response?.status === 401) {
      const session = (error.config as SessionRequest | undefined)?.salesSession;
      if (session && sessionStorage.getItem(tokenKey(session.scope)) === session.token) {
        const keys = session.scope === "admin" ? ["adminToken", "adminInfo"] : ["token", "user", "role", "userId"];
        keys.forEach(key => sessionStorage.removeItem(shopKey(key)));
        window.dispatchEvent(new CustomEvent("sales:session-expired", { detail: { scope: session.scope } }));
      }
    }
    return Promise.reject(error);
  });
  return client;
}

export const customerApi = createSessionClient(() => "customer");
export const adminApi = createSessionClient(() => "admin", API_BASE_URL + adminApiPath);
// Shared public/legacy services retain route-based compatibility.
export default createSessionClient(currentScope);
