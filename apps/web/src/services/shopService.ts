import { isAxiosError } from "axios";
import { managedStoreId } from "../config/shop";
import { adminApi, customerApi } from "../middlewares/axiosConfig";
import { parseV2EntityId } from "./database-v2.contract";
import { isStorefrontPage, type StorefrontPage } from "./storefrontPage";

export interface ShopProfile { storeId: string; name: string }
/** A shop that closed has no page. Its customers may still read their orders. */
export interface VisitedShop extends ShopProfile { page: StorefrontPage | null }

/** Reads the shop of this page, or null when there is no such shop. The base URL of the client already names the shop. */
export const getShop = async (signal: AbortSignal): Promise<VisitedShop | null> => {
  try {
    const { data } = await customerApi.get<{ data?: { storeId?: unknown; name?: unknown; open?: unknown; page?: unknown } }>("", { signal });
    const storeId = parseV2EntityId(data.data?.storeId);
    const name = data.data?.name;
    const page = data.data?.open === false ? null : data.data?.page;
    if (!storeId || typeof name !== "string" || !name.trim() || (page !== null && !isStorefrontPage(page)) || (page === null && data.data?.open !== false)) throw new TypeError("Invalid shop");
    return { storeId, name: name.trim(), page };
  } catch (error) {
    if (isAxiosError<{ error?: { code?: string } }>(error) && error.response?.data?.error?.code === "STORE_NOT_FOUND") return null;
    throw error;
  }
};

/** Reads the draft of a shop, or one of its saved pages, for its owner. The base URL already names the shop. */
export const getPreviewShop = async (revision: string | null, signal: AbortSignal): Promise<{ name: string; industryCode: string; page: StorefrontPage } | null> => {
  let body;
  try {
    body = await customerApi.get<{ data?: { name?: unknown; industryCode?: unknown; config?: unknown; page?: unknown } }>(
      revision === null ? "/storefront" : `/storefront/revisions/${encodeURIComponent(revision)}/preview`, { signal });
  } catch (error) {
    if (isAxiosError(error) && (error.response?.status === 404 || error.response?.status === 403)) return null;
    throw error;
  }
  const { name, industryCode, config, page = config } = body.data.data ?? {};
  if (typeof name !== "string" || !name.trim() || typeof industryCode !== "string" || !isStorefrontPage(page)) throw new TypeError("Invalid preview");
  return { name: name.trim(), industryCode, page };
};

export interface ManagedShopProfile extends ShopProfile { slug: string; open: boolean }

/** Reads the shop of this back office for the people who run it. */
export const getManagedShop = async (signal: AbortSignal): Promise<ManagedShopProfile | null> => {
  let body;
  try {
    body = await adminApi.get<{ data?: Partial<Record<keyof ManagedShopProfile, unknown>> }>("", { signal });
  } catch (error) {
    if (isAxiosError(error) && (error.response?.status === 404 || error.response?.status === 403)) return null;
    throw error;
  }
  const { storeId, slug, name, open } = body.data.data ?? {};
  if (!managedStoreId || storeId !== managedStoreId || typeof slug !== "string" || typeof open !== "boolean"
    || typeof name !== "string" || !name.trim()) throw new TypeError("Invalid managed shop");
  return { storeId: managedStoreId, slug, name: name.trim(), open };
};
