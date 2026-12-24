import { QueryTypes } from "sequelize";
import type { V2Persistence } from "../../../database/v2/persistence.js";
import type { OpenShop, OpenShopFinder } from "../application/open-shop.js";
import { LEGACY_STORE_SLUG } from "./legacy-store.js";

/** Reads the shop every time, so taking a shop offline works at once. Happyshop was open before publishing existed. */
export const createOpenShopFinder = (persistence: V2Persistence): OpenShopFinder => async (slug) => {
    const [shop] = await persistence.sequelize.query<OpenShop>(
        `SELECT CAST(s.id AS TEXT) AS "storeId", s.slug, s.name FROM stores s LEFT JOIN storefronts f ON f.store_id = s.id
         WHERE s.slug = ? AND s.status = 'active' AND (f.live_revision_id IS NOT NULL OR s.slug = ?)`,
        { replacements: [slug, LEGACY_STORE_SLUG], type: QueryTypes.SELECT },
    );
    return shop ?? null;
};
