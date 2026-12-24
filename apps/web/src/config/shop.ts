/**
 * The shop of this page, read once from the address. Another shop is another page load, so the browser itself
 * drops the state, the pending requests and the chat connection of the previous shop.
 * An address without /s/{slug} belongs to happyshop, whose old links, sessions and carts keep working.
 */
const [, named, rest = ""] = /^\/s\/([^/]+)(.*)$/.exec(window.location.pathname) ?? [];

// Happyshop has one address only.
if (named === "happyshop") {
  const { search, hash } = window.location;
  window.history.replaceState(window.history.state, "", `/${rest.replace(/^\/+/, "")}${search}${hash}`);
}

/** Null on the pages of happyshop. */
export const shopSlug: string | null = named === undefined || named === "happyshop" ? null : named;
export const shopSlugIsValid = shopSlug === null || (shopSlug.length <= 48 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(shopSlug));
/** Part of the page address that the router leaves out. */
export const shopBase = shopSlug === null ? "" : `/s/${shopSlug}`;
export const shopApiPath = shopSlug === null ? "" : `/shops/${shopSlug}`;
/** Address of a storefront page for plain links. Router links add the shop themselves. */
export const shopPath = (path: string): string => shopBase + path;
/** Browser storage key of one shop. One browser may be signed in to several shops. */
export const shopKey = (name: string): string => shopSlug === null ? name : `shop:${shopSlug}:${name}`;
