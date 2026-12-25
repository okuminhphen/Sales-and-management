import type { Solution } from "../../catalog/application/product-profiles.js";
import { storefrontConfig, type StorefrontConfig } from "./storefront-config.js";
import { presetConfig } from "./storefront-presets.js";
import { draftConfig } from "./studio.contract.js";

/**
 * A saved page in the version the web draws, or null when it cannot be read.
 * A saved revision never changes, so one of version 1 is converted each time it is read.
 */
export const readPage = (solution: Solution, saved: unknown): StorefrontConfig | null => {
    const old = draftConfig.safeParse(saved);
    if (old.success) return presetConfig(solution, old.data);
    const page = storefrontConfig(solution).safeParse(saved);
    return page.success ? page.data : null;
};

/** What a shop shows when it has not chosen a page of its own. */
export const plainPage = (solution: Solution, shopName: string): StorefrontConfig =>
    presetConfig(solution, { layout: "hero", palette: "cream", headline: shopName });
