// Browser hints only. Authorization and both deadlines are enforced by the API.
function claims(token: string) {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const value = JSON.parse(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")));
    return typeof value?.sid === "string" && value.sid ? value as { sid: string; iat: number; exp: number } : null;
  } catch { return null; }
}

export const SESSION_IDLE_MS = 2 * 60 * 60 * 1000;
export const sessionId = (token: string | undefined | null) => token ? claims(token)?.sid ?? token : token;
export const sameLogin = (a?: string | null, b?: string | null) => sessionId(a) === sessionId(b);
export const renewable = (token: string) => claims(token) !== null;
const receiptKey = (sid: string) => "session:receipt:" + sid;

const tokenKeysFor = (token: string) => Object.keys(sessionStorage).filter(key =>
  /^(?:(?:shop:[^:]+|store:\d+):)?(?:adminToken|token)$/.test(key) && sameLogin(sessionStorage.getItem(key), token));

export function forgetUnusedReceipt(token: string) {
  const data = claims(token);
  if (data && !tokenKeysFor(token).length) sessionStorage.removeItem(receiptKey(data.sid));
}

export function rememberReceipt(token: string) {
  const data = claims(token);
  if (data) sessionStorage.setItem(receiptKey(data.sid), String(Date.now()));
}

export function tokenAge(token: string) {
  const data = claims(token);
  const received = data && sessionStorage.getItem(receiptKey(data.sid));
  const elapsed = received ? Date.now() - Number(received) : 0;
  const duration = data ? (data.exp - data.iat) * 1000 : Infinity;
  return { due: elapsed >= 600_000 || elapsed >= duration, expired: elapsed >= duration };
}

// Only overwrite copies of the issuing login. A password change may supersede a pending renewal.
export function replaceSession(previous: string, token: string) {
  if (!renewable(token) || !sameLogin(previous, token)) return;
  const keys = tokenKeysFor(previous);
  if (!keys.length) return;
  rememberReceipt(token);
  for (const key of keys) {
    sessionStorage.setItem(key, token);
    const info = key.replace(/adminToken$|token$/, name => name === "adminToken" ? "adminInfo" : "user");
    const raw = sessionStorage.getItem(info);
    if (!raw) continue;
    try {
      const saved = JSON.parse(raw);
      if (sameLogin(saved?.token, previous)) sessionStorage.setItem(info, JSON.stringify({ ...saved, token }));
    } catch { /* Malformed profile data is handled by the normal session reader. */ }
  }
  window.dispatchEvent(new CustomEvent("sales:session-renewed", { detail: token }));
}
