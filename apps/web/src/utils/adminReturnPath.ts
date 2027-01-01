import { parseV2EntityId } from "../services/database-v2.contract";
import { orderNeeds } from "../services/shopOrdersService";

const KNOWN_NEEDS = new Set<string>(["all", ...orderNeeds]);
const TAB = /^[a-z-]{1,40}$/;

/** The back-office screen a person was on before the sign-in. Anything else leads to the first screen. */
export const adminReturnPath = (state: unknown): string => {
  const { pathname, search } = (state as { from?: { pathname?: unknown; search?: unknown } | null } | null)?.from ?? {};
  if (pathname === "/admin/stock-request" && search === "") return pathname;
  if (pathname !== "/admin" || typeof search !== "string") return "/admin";
  if (search === "") return "/admin";
  if (!search.startsWith("?")) return "/admin";
  const params = new URLSearchParams(search);
  const entries = [...params.entries()];
  const keys = new Set(entries.map(([key]) => key));
  if (keys.size !== entries.length) return "/admin";
  const tab = params.get("tab");
  if (!tab || !TAB.test(tab)) return "/admin";
  if (keys.size === 1) return `/admin?tab=${tab}`;
  if (keys.size === 2) {
    if (tab === "products") {
      const product = params.get("product");
      if (product && parseV2EntityId(product) === product) return `/admin?tab=products&product=${product}`;
    }
    if (tab === "orders") {
      const need = params.get("need");
      if (need && KNOWN_NEEDS.has(need)) return `/admin?tab=orders&need=${need}`;
      const order = params.get("order");
      if (order && parseV2EntityId(order) === order) return `/admin?tab=orders&order=${order}`;
    }
    if (tab === "messages") {
      const conversation = params.get("conversation");
      if (conversation && parseV2EntityId(conversation) === conversation) return `/admin?tab=messages&conversation=${conversation}`;
    }
  }
  return "/admin";
};
