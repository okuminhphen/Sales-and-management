import axios, { type InternalAxiosRequestConfig } from "axios";
import { API_BASE_URL } from "../config/constants";
import { adminApiPath, previewStoreId, shopApiPath, shopBase, shopKey } from "../config/shop";
import { renewable, tokenAge } from "../config/session";
import { expire, renewSession, tokenKey, type SessionScope } from "./sessionRenewal";

const currentScope = (): SessionScope => window.location.pathname.startsWith(`${shopBase}/admin`) ? "admin" : "customer";
const excluded = /^\/?(?:admin\/)?(?:login|logout|register|renew|auth)(?:[/?]|$)/;

function createSessionClient(scopeOf: () => SessionScope, baseURL = API_BASE_URL + shopApiPath) {
  const client = axios.create({ baseURL, withCredentials: true, timeout: 15_000 });
  client.interceptors.request.use((config: InternalAxiosRequestConfig) => {
    const scope = scopeOf();
    const token = sessionStorage.getItem(previewStoreId !== null ? "token" : tokenKey(scope));
    if (!token || config.headers.has("Authorization")) return config;
    config.headers.set("Authorization", `Bearer ${token}`);
    if (previewStoreId !== null || excluded.test(config.url ?? "")) return config;

    // Capture the login synchronously. Wrap only the transport, so retrying does not
    // run transforms twice or regenerate a body, FormData boundary or idempotency key.
    const transport = axios.getAdapter(config.adapter);
    config.adapter = async request => {
      const send = (credential: string) => {
        if (request.signal?.aborted) throw new axios.CanceledError();
        request.headers.set("Authorization", `Bearer ${credential}`);
        return transport(request);
      };
      const sent = tokenAge(token).due ? await renewSession(scope, token, "early") : token;
      try {
        return await send(sent);
      } catch (error) {
        if (!axios.isAxiosError(error) || error.response?.status !== 401 || request.signal?.aborted) throw error;
        if (!renewable(sent)) {
          expire(scope, sent);
          throw error;
        }
        const next = await renewSession(scope, sent, "required");
        try {
          return await send(next);
        } catch (retryError) {
          if (axios.isAxiosError(retryError) && retryError.response?.status === 401) expire(scope, next);
          throw retryError;
        }
      }
    };
    return config;
  }, undefined, { synchronous: true });
  return client;
}

export const customerApi = createSessionClient(() => "customer");
export const adminApi = createSessionClient(() => "admin", API_BASE_URL + adminApiPath);
export default createSessionClient(currentScope);
