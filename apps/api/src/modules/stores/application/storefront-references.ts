import type { ProblemDetail } from "../../../shared/http/data-endpoint.js";
import type { StorefrontConfig } from "./storefront-config.js";

/** One id inside a page, and where it stands. */
export type PageReference = Readonly<{ of: "category" | "product" | "asset"; id: string; path: ProblemDetail["path"] }>;

/** Everything a page points to. Whoever saves or publishes it checks that all of it belongs to the shop. */
export const pageReferences = (page: StorefrontConfig): PageReference[] => page.home.flatMap((block, index): PageReference[] => {
    const at = (of: PageReference["of"], id: string | undefined, ...path: (string | number)[]): PageReference[] =>
        id === undefined ? [] : [{ of, id, path: ["home", index, ...path] }];
    switch (block.type) {
        case "hero": return [
            ...at("asset", block.imageAssetId, "imageAssetId"),
            ...(block.action?.to === "category" ? at("category", block.action.categoryId, "action", "categoryId") : []),
            ...(block.action?.to === "product" ? at("product", block.action.productId, "action", "productId") : []),
        ];
        case "categories": return (block.categoryIds ?? []).flatMap((id, place) => at("category", id, "categoryIds", place));
        case "products":
            if (block.source === "category") return at("category", block.categoryId, "categoryId");
            return block.source === "picked" ? block.productIds.flatMap((id, place) => at("product", id, "productIds", place)) : [];
        case "finder": return at("category", block.categoryId, "categoryId");
        case "story": return at("asset", block.imageAssetId, "imageAssetId");
        default: return [];
    }
});
