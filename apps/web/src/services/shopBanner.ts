import { firstImageUrl } from "../components/storefront/ProductCard/ProductCard";
import { getActiveBannerService } from "./bannerService";

export interface ShopBanner { imageUrl: string; name: string; url: string }

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** A banner may only lead to a page of the same site. */
export const normalizeInternalPath = (value: unknown): string => {
  if (typeof value !== "string" || !value.startsWith("/") || /[\\\u0000-\u001f]/.test(value)) return "/products";
  try { return new URL(value, "https://happyshop.invalid").origin === "https://happyshop.invalid" ? value : "/products"; }
  catch { return "/products"; }
};

export const normalizeHero = (value: unknown, shopName = "HappyShop"): ShopBanner | null => {
  if (!isRecord(value)) return null;
  const imageUrl = firstImageUrl(value.image);
  if (!imageUrl) return null;
  return { imageUrl, url: normalizeInternalPath(value.url),
    name: typeof value.name === "string" && value.name.trim() ? value.name.trim() : `Sản phẩm ${shopName}` };
};

/** The first banner a shop has switched on, or null. */
export const readShopBanner = async (shopName: string): Promise<ShopBanner | null> => {
  const items: unknown = (await getActiveBannerService()).data?.DT;
  return Array.isArray(items) ? items.map((item) => normalizeHero(item, shopName)).find(Boolean) ?? null : null;
};
