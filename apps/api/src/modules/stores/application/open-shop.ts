import { z } from "zod";

/** What anyone may know about a shop that is open to the public. */
export type OpenShop = Readonly<{ storeId: string; slug: string; name: string }>;

export const shopSlug = z.string().max(48).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

/** Finds a shop that anyone may visit. A draft, suspended or unknown shop is null. */
export type OpenShopFinder = (slug: string) => Promise<OpenShop | null>;

/** What the people who run a shop see of it, open or not. */
export type ManagedShop = OpenShop & Readonly<{ open: boolean }>;
export type ManagedShopFinder = (storeId: string) => Promise<ManagedShop | null>;
