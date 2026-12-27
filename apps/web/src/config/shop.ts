import { forgetUnusedReceipt, sameLogin } from "./session";
/**
 * The shop of this page, read once from the address. Another shop is another page load, so the browser itself
 * drops the state, the pending requests and the chat connection of the previous shop.
 * /s/{slug} is the storefront of a shop and /stores/{storeId} its back office, which also opens a draft.
 * /stores/{storeId}/preview shows that storefront to its owner before customers can visit it.
 * Any other address belongs to happyshop, whose old links, sessions and carts keep working.
 */
const { pathname } = window.location;
const [, named, rest = ""] = /^\/s\/([^/]+)(.*)$/.exec(pathname) ?? [];
const [, numbered, preview] = /^\/stores\/([^/]+)(\/preview(?=\/|$))?/.exec(pathname) ?? [];

// Happyshop has one storefront address only.
if (named === "happyshop") {
  const { search, hash } = window.location;
  window.history.replaceState(window.history.state, "", `/${rest.replace(/^\/+/, "")}${search}${hash}`);
}

/** Set only on the storefront of a shop other than happyshop. */
export const shopSlug: string | null = named === undefined || named === "happyshop" ? null : named;
/** Set only in the back office of a shop that is named by its number. */
export const managedStoreId: string | null = preview ? null : numbered ?? null;
/** Set only where an owner looks at a page that is not published. */
export const previewStoreId: string | null = preview ? numbered : null;
const storeId = managedStoreId ?? previewStoreId;
export const shopAddressIsValid = shopSlug !== null
  ? shopSlug.length <= 48 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(shopSlug)
  : storeId === null || (/^[1-9]\d{0,18}$/.test(storeId) && BigInt(storeId) <= 9_223_372_036_854_775_807n);
/** Part of the page address that the router leaves out. */
export const shopBase = shopSlug !== null ? `/s/${shopSlug}` : storeId !== null ? `/stores/${storeId}${preview ?? ""}` : "";
export const shopApiPath = shopSlug !== null ? `/shops/${shopSlug}` : storeId !== null ? `/stores/${storeId}` : "";
/** The back office of happyshop names no shop in its calls. */
export const adminApiPath = managedStoreId !== null ? shopApiPath : "";
/** Address of a storefront page for plain links. Router links add the shop themselves. */
export const shopPath = (path: string): string => shopBase + path;
const managedKey = (storeId: string, name: string): string => `store:${storeId}:${name}`;
/** Browser storage key of one shop. One browser may be signed in to several shops. */
export const shopKey = (name: string): string =>
  shopSlug !== null ? `shop:${shopSlug}:${name}` : previewStoreId !== null ? `preview:${previewStoreId}:${name}`
    : managedStoreId !== null ? managedKey(managedStoreId, name) : name;
const sessionKeys: Record<string, string[]> = { token: ["token", "user", "role", "userId"], adminToken: ["adminToken", "adminInfo"] };
/** Removes one sign-in from this tab: the list of shops and every back office opened with it. Other sign-ins stay. */
export const forgetSession = (token: string): void => {
  for (const key of Object.keys(sessionStorage)) {
    const [, shop, name] = /^((?:store:\d+:|shop:[^:]+:)?)(token|adminToken)$/.exec(key) ?? [];
    if (name && sameLogin(sessionStorage.getItem(key), token)) sessionKeys[name].forEach((part) => sessionStorage.removeItem(shop + part));
  }
  forgetUnusedReceipt(token);
};
/** Address of the back office of any shop, and the storage keys its pages will read. */
export const backOffice = ({ storeId, slug }: { storeId: string; slug: string }) => slug === "happyshop"
  ? { path: "/admin", key: (name: string) => name }
  : { path: `/stores/${storeId}/admin`, key: (name: string) => managedKey(storeId, name) };
