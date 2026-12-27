import axios from "axios";
import { API_BASE_URL } from "../config/constants";
import { adminApiPath, previewStoreId, shopApiPath, shopKey } from "../config/shop";
import { forgetUnusedReceipt, renewable, replaceSession, sameLogin, sessionId, tokenAge } from "../config/session";

export type SessionScope = "customer" | "admin";
export const tokenKey = (scope: SessionScope) => shopKey(scope === "admin" ? "adminToken" : "token");
const pending = new Map<string, Promise<string>>();
const temporary = () => new Error("Chưa thể gia hạn phiên đăng nhập. Vui lòng thử lại sau.");
const changed = () => new Error("Phiên đăng nhập đã thay đổi.");

export function expire(scope: SessionScope, token: string) {
  if (previewStoreId !== null || !sameLogin(sessionStorage.getItem(tokenKey(scope)), token)) return;
  const keys = scope === "admin" ? ["adminToken", "adminInfo"] : ["token", "user", "role", "userId"];
  keys.forEach(key => sessionStorage.removeItem(shopKey(key)));
  forgetUnusedReceipt(token);
  window.dispatchEvent(new CustomEvent("sales:session-expired", { detail: { scope } }));
}

async function requestToken(scope: SessionScope, token: string) {
  const path = scope === "admin" ? adminApiPath + "/admin/renew" : shopApiPath + "/renew";
  const result = await axios.post(API_BASE_URL + path, null, {
    headers: { Authorization: "Bearer " + token }, timeout: 15_000,
  });
  const next = result.data?.DT?.token;
  if (typeof next !== "string" || !sameLogin(next, token)) throw temporary();
  return next;
}

/** The socket may borrow a renewal, but must never end a browser session. */
export async function renewSession(scope: SessionScope, token: string, mode: "early" | "required" | "socket") {
  const current = () => sessionStorage.getItem(tokenKey(scope));
  const issuing = current();
  if (previewStoreId !== null || !issuing || !sameLogin(issuing, token)) throw changed();
  if (issuing !== token) return issuing; // another response already rotated this credential
  if (!renewable(token)) throw changed();
  const sid = sessionId(token)!;
  let request = pending.get(sid);
  if (!request) {
    request = requestToken(scope, token).finally(() => pending.delete(sid));
    pending.set(sid, request);
  }
  let next: string;
  try {
    next = await request;
  } catch (error) {
    const latest = current();
    if (!latest || !sameLogin(latest, token)) throw changed();
    if (latest !== token) return latest;
    if ((error as { response?: { status?: number } })?.response?.status === 401) {
      if (mode !== "socket") expire(scope, token);
      throw error;
    }
    if (mode === "early" && !tokenAge(token).expired) return token;
    const failure = temporary();
    if (mode !== "socket") window.dispatchEvent(new CustomEvent("sales:renewal-unavailable", { detail: failure.message }));
    throw failure;
  }
  const latest = current();
  if (!latest || !sameLogin(latest, token)) throw changed();
  if (latest !== token) return latest;
  replaceSession(token, next);
  return next;
}
