import { QueryTypes } from "sequelize";
import type { V2Persistence } from "../../../database/v2/persistence.js";
import type { ManagedShop, ManagedShopFinder, OpenShop, OpenShopFinder } from "../application/open-shop.js";
import { LEGACY_STORE_SLUG } from "./legacy-store.js";

const shops = `SELECT CAST(s.id AS TEXT) AS "storeId", s.slug, s.name`;
const tables = "FROM stores s LEFT JOIN storefronts f ON f.store_id = s.id";
/** Happyshop was open before publishing existed. */
const isOpen = "(s.status = 'active' AND (f.live_revision_id IS NOT NULL OR s.slug = ?))";

/** Reads the shop every time, so taking a shop offline works at once. */
export const createOpenShopFinder = (persistence: V2Persistence): OpenShopFinder => async (slug) => {
    const [shop] = await persistence.sequelize.query<OpenShop>(
        `${shops} ${tables} WHERE s.slug = ? AND ${isOpen}`,
        { replacements: [slug, LEGACY_STORE_SLUG], type: QueryTypes.SELECT },
    );
    return shop ?? null;
};

/** Finds a shop in any state, for the people who run it. */
export const createManagedShopFinder = (persistence: V2Persistence): ManagedShopFinder => async (storeId) => {
    const [shop] = await persistence.sequelize.query<ManagedShop>(
        `${shops}, ${isOpen} AS open ${tables} WHERE s.id = ?`,
        { replacements: [LEGACY_STORE_SLUG, storeId], type: QueryTypes.SELECT },
    );
    return shop ?? null;
};
