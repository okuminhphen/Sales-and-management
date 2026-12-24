import { shopKey } from "../../config/shop";

const storageKey = shopKey("product-directory-anchors");
type ProductAnchor = { entry: string; query: string; productId: string; offset: number };

function readAnchors(): ProductAnchor[] {
  try {
    const stored: unknown = JSON.parse(sessionStorage.getItem(storageKey) ?? "[]");
    if (!Array.isArray(stored)) return [];
    return stored.filter((item): item is ProductAnchor => item && typeof item.entry === "string"
      && typeof item.query === "string" && typeof item.productId === "string" && /^[1-9]\d{0,18}$/.test(item.productId)
      && typeof item.offset === "number" && Number.isFinite(item.offset)).slice(-20);
  } catch { return []; }
}

export function rememberProductAnchor(entry: string, query: string, productId: string, link: HTMLAnchorElement) {
  try {
    const others = readAnchors().filter(item => item.entry !== entry);
    const anchor: ProductAnchor = { entry, query, productId, offset: link.getBoundingClientRect().top };
    sessionStorage.setItem(storageKey, JSON.stringify([...others, anchor].slice(-20)));
  } catch { /* A full/blocked session store must not block product navigation. */ }
}

export const readProductAnchor = (entry: string, query: string) =>
  readAnchors().find(item => item.entry === entry && item.query === query);

export function forgetProductAnchor(entry: string) {
  try { sessionStorage.setItem(storageKey, JSON.stringify(readAnchors().filter(item => item.entry !== entry))); }
  catch { /* Native history still works if persistence is unavailable. */ }
}
