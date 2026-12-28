import type { palettes } from "./storeStudio";

/** The page a shop shows, version 2. Contract: specs/011-storefront-contract/contracts/storefront-config.md. */
type Target = { to: "products" } | { to: "category"; categoryId: string } | { to: "product"; productId: string };
export type StorefrontBlock =
  | { type: "hero"; style: "photo" | "plain"; title: string; text?: string; imageAssetId?: string; imageAlt?: string; action?: { label: string } & Target }
  | { type: "search"; title: string }
  | { type: "categories"; title: string; style: "tiles" | "chips"; categoryIds?: string[] }
  | ({ type: "products"; title: string } & (
    | { source: "newest" | "available"; limit: number }
    | { source: "category"; categoryId: string; limit: number }
    | { source: "picked"; productIds: string[] }))
  | { type: "finder"; title: string; field: string; categoryId?: string }
  | { type: "compare"; title: string; productKind: string }
  | { type: "story"; title: string; text: string; imageAssetId?: string; imageAlt?: string }
  | { type: "pickup"; title: string };
export type BlockOf<T extends StorefrontBlock["type"]> = Extract<StorefrontBlock, { type: T }>;
export type CardLayout = "portrait" | "square" | "wide" | "rows";
export type StorefrontPage = {
  /** URLs for display only, resolved for the visible revision. */
  images?: Record<string, string>;
  schemaVersion: 2; palette: keyof typeof palettes; fontPair: "clean" | "book"; home: StorefrontBlock[];
  listing: { layout: CardLayout; facets: string[] };
  detail: { layout: "galleryFirst" | "specsFirst" };
};

/** The server checks a page before it is saved and again when it is read. This only tells a page from an answer of something else. */
export const isStorefrontPage = (value: unknown): value is StorefrontPage => {
  const page = value as Partial<StorefrontPage> | null | undefined;
  return page?.schemaVersion === 2 && Array.isArray(page.home) && Array.isArray(page.listing?.facets) && Boolean(page.detail);
};
