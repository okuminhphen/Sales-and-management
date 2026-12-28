import { QueryTypes } from "sequelize";
import type { V2Persistence } from "../../../database/v2/persistence.js";
import type { ShopPhoto } from "../application/shop-photos.js";
import type { StorefrontConfig } from "../application/storefront-config.js";

/** Only resolve images visible on this revision. URLs never enter the saved config. */
export async function withPageImages(db: V2Persistence, storeId: string, page: StorefrontConfig) {
    const ids = page.home.flatMap(block =>
        (block.type === "story" || (block.type === "hero" && block.style === "photo")) && block.imageAssetId ? [block.imageAssetId] : []);
    if (!ids.length) return page;
    const photos = await db.sequelize.query<ShopPhoto>("SELECT id, url FROM store_assets WHERE store_id = ? AND id IN (?)",
        { type: QueryTypes.SELECT, replacements: [storeId, ids] });
    return { ...page, images: Object.fromEntries(photos.map(({ id, url }) => [id, url])) };
}
