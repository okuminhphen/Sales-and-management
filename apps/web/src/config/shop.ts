/**
 * The shop of this page, read once from the address. Another shop is another page load, so the browser itself
 * drops the state, the pending requests and the chat connection of the previous shop.
 * /s/{slug} is the storefront of a shop and /stores/{storeId} its back office, which also opens a draft.
 * Any other address belongs to happyshop, whose old links, sessions and carts keep working.
 */
const { pathname } = window.location;
const [, named, rest = ""] = /^\/s\/([^/]+)(.*)$/.exec(pathname) ?? [];
const [, managed] = /^\/stores\/([^/]+)/.exec(pathname) ?? [];

// Happyshop has one storefront address only.
if (named === "happyshop") {
  const { search, hash } = window.location;
  window.history.replaceState(window.history.state, "", `/${rest.replace(/^\/+/, "")}${search}${hash}`);
}

/** Set only on the storefront of a shop other than happyshop. */
export const shopSlug: string | null = named === undefined || named === "happyshop" ? null : named;
/** Set only in the back office of a shop that is named by its number. */
export const managedStoreId: string | null = managed ?? null;
export const shopAddressIsValid = shopSlug !== null
  ? shopSlug.length <= 48 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(shopSlug)
  : managedStoreId === null || (/^[1-9]\d{0,18}$/.test(managedStoreId) && BigInt(managedStoreId) <= 9_223_372_036_854_775_807n);
/** Part of the page address that the router leaves out. */
export const shopBase = shopSlug !== null ? `/s/${shopSlug}` : managedStoreId !== null ? `/stores/${managedStoreId}` : "";
export const shopApiPath = shopSlug !== null ? `/shops/${shopSlug}` : shopBase;
/** The back office of happyshop names no shop in its calls. */
export const adminApiPath = managedStoreId !== null ? shopApiPath : "";
/** Address of a storefront page for plain links. Router links add the shop themselves. */
export const shopPath = (path: string): string => shopBase + path;
/** Browser storage key of one shop. One browser may be signed in to several shops. */
export const shopKey = (name: string): string =>
  shopSlug !== null ? `shop:${shopSlug}:${name}` : managedStoreId !== null ? `store:${managedStoreId}:${name}` : name;
