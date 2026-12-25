import type { z } from "zod";
import type { Solution } from "../../catalog/application/product-profiles.js";
import type { StorefrontBlock, StorefrontConfig } from "./storefront-config.js";
import type { draftConfig } from "./studio.contract.js";

type Choice = Omit<z.infer<typeof draftConfig>, "schemaVersion">;
type Arrangement = Pick<StorefrontConfig, "listing" | "detail"> & { blocks: StorefrontBlock[] };

const newest = (title: string): StorefrontBlock => ({ type: "products", title, source: "newest", limit: 8 });
const inStock = (title: string, limit: 8 | 12 = 8): StorefrontBlock => ({ type: "products", title, source: "available", limit });
const groups = (title: string, style: "tiles" | "chips" = "tiles"): StorefrontBlock => ({ type: "categories", title, style });
const gallery = { layout: "galleryFirst" } as const;
const specs = { layout: "specsFirst" } as const;

const clothes = ["size", "shoeSize", "color", "material"];
const devices = ["brand", "ramGb", "storageGb"];
const rooms = ["widthCm", "room", "material"];
// Only the filters of the category being viewed are shown, so a mixed store can list them all.
const mixed = ["size", "shoeSize", "color", "material", "brand", "storageGb", "caseMm", "widthCm", "weightG"];

const arrangements: Record<Solution, Record<Choice["layout"], Arrangement>> = {
    fashion: {
        hero: { blocks: [newest("Hàng mới về"), groups("Tìm theo nhóm")], listing: { layout: "portrait", facets: clothes }, detail: gallery },
        categories: { blocks: [groups("Bạn đang tìm gì?"), inStock("Có sẵn tại shop")], listing: { layout: "portrait", facets: clothes }, detail: gallery },
        list: {
            blocks: [{ type: "finder", title: "Tìm món vừa với bạn", field: "size" }, inStock("Có sẵn tại shop", 12)],
            listing: { layout: "rows", facets: clothes }, detail: specs,
        },
    },
    electronics: {
        hero: {
            blocks: [newest("Thiết bị mới"), { type: "compare", title: "So sánh hai máy", productKind: "phone" }],
            listing: { layout: "square", facets: devices }, detail: gallery,
        },
        categories: {
            blocks: [
                { type: "search", title: "Tìm thiết bị" }, groups("Theo loại thiết bị", "chips"),
                { type: "finder", title: "Theo thương hiệu", field: "brand" },
            ],
            listing: { layout: "square", facets: devices }, detail: gallery,
        },
        list: {
            blocks: [
                { type: "search", title: "Tìm theo cấu hình" }, { type: "compare", title: "So sánh hai máy", productKind: "phone" },
                inStock("Máy có sẵn", 12),
            ],
            listing: { layout: "rows", facets: devices }, detail: specs,
        },
    },
    furniture: {
        hero: {
            blocks: [{ type: "finder", title: "Chọn theo phòng", field: "room" }, newest("Món mới về")],
            listing: { layout: "wide", facets: rooms }, detail: gallery,
        },
        categories: { blocks: [groups("Đồ cho từng góc nhà"), inStock("Có sẵn hôm nay")], listing: { layout: "wide", facets: rooms }, detail: gallery },
        list: {
            blocks: [
                { type: "finder", title: "Nhà bạn còn bao nhiêu chỗ?", field: "widthCm" }, inStock("Có sẵn hôm nay"),
                { type: "pickup", title: "Điểm nhận hàng" },
            ],
            listing: { layout: "wide", facets: rooms }, detail: specs,
        },
    },
    general: {
        hero: { blocks: [newest("Gợi ý hôm nay"), groups("Đi theo nhóm hàng")], listing: { layout: "square", facets: mixed }, detail: gallery },
        categories: {
            blocks: [{ type: "search", title: "Tìm trong cửa hàng" }, groups("Bạn cần gì hôm nay?"), inStock("Có sẵn hôm nay")],
            listing: { layout: "square", facets: mixed }, detail: gallery,
        },
        list: {
            blocks: [{ type: "search", title: "Tìm trong cửa hàng" }, inStock("Có sẵn hôm nay", 12), groups("Nhóm hàng", "chips")],
            listing: { layout: "rows", facets: mixed }, detail: specs,
        },
    },
};

/**
 * One of the three arrangements every solution has, usable without AI. A version 1 draft holds exactly
 * such a choice, so this is also how it becomes version 2: same headline, colour and kind of layout.
 */
export function presetConfig(solution: Solution, { layout, headline, palette }: Choice): StorefrontConfig {
    const { blocks, listing, detail } = structuredClone(arrangements[solution][layout]);
    return {
        schemaVersion: 2, palette, fontPair: "clean",
        home: [{ type: "hero", style: layout === "hero" ? "photo" : "plain", title: headline }, ...blocks],
        listing, detail,
    };
}
