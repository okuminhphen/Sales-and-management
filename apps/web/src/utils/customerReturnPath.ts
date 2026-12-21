type CustomerReturnLocation = { pathname: string; search: string; hash: string };

const customerReturnLocation = (state: unknown): CustomerReturnLocation | undefined => {
  if (!state || typeof state !== "object" || !("from" in state)) return;
  const from = state.from;
  if (!from || typeof from !== "object" || !("pathname" in from) || typeof from.pathname !== "string") return;
  const { pathname } = from;
  const search = "search" in from ? from.search : "";
  const hash = "hash" in from ? from.hash : "";
  if (typeof search !== "string" || typeof hash !== "string"
      || (search !== "" && !search.startsWith("?")) || (hash !== "" && !hash.startsWith("#"))
      || !/^\/(?:products|favorites|cart|payment|payment-status|about|contact|studio(?:\/[1-9]\d{0,18})?|product\/[1-9]\d*|orders\/(?:user|details)\/[1-9]\d*|user-account\/[1-9]\d*)?$/.test(pathname)
      || /[\\\u0000-\u001f\u007f]/.test(pathname + search + hash)) return;
  return { pathname, search, hash };
};

export const customerReturnPath = (state: unknown): string => {
  const from = customerReturnLocation(state);
  return from ? from.pathname + from.search + from.hash : "/";
};

export const customerReturnState = (state: unknown): { from: CustomerReturnLocation } | undefined => {
  const from = customerReturnLocation(state);
  return from ? { from } : undefined;
};
