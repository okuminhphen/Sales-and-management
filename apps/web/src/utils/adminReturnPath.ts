/** The back-office screen a person was on before the sign-in. Anything else leads to the first screen. */
export const adminReturnPath = (state: unknown): string => {
  const { pathname, search } = (state as { from?: { pathname?: unknown; search?: unknown } | null } | null)?.from ?? {};
  if (pathname === "/admin/stock-request" && search === "") return pathname;
  return pathname === "/admin" && typeof search === "string" && /^\?tab=[a-z-]{1,40}$/.test(search) ? pathname + search : "/admin";
};
