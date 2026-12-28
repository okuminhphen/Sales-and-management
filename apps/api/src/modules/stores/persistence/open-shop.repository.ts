import { QueryTypes } from "sequelize";
import type { V2Persistence } from "../../../database/v2/persistence.js";
import { reportDependencyFailure } from "../../../observability/dependency-failure.js";
import type { Solution } from "../../catalog/application/product-profiles.js";
import type { ManagedShop, ManagedShopFinder, OpenShopFinder, ShopPageReader } from "../application/open-shop.js";
import { plainPage, readPage } from "../application/storefront-page.js";
import { withPageImages } from "./page-images.js";
import { LEGACY_STORE_SLUG } from "./legacy-store.js";

const shops = `SELECT CAST(s.id AS TEXT) AS "storeId", s.slug, s.name`;
const tables = "FROM stores s LEFT JOIN storefronts f ON f.store_id = s.id";
/** Happyshop was open before publishing existed. */
const isOpen = "(s.status = 'active' AND (f.live_revision_id IS NOT NULL OR s.slug = ?))";

/** Reads the shop every time, so taking a shop offline works at once. */
export const createOpenShopFinder = (persistence: V2Persistence): OpenShopFinder => async (slug) => {
    // A customer profile can only be opened while the shop is, so a draft has none.
    const [shop] = await persistence.sequelize.query<ManagedShop>(
        `${shops}, ${isOpen} AS open ${tables} WHERE s.slug = ? AND (${isOpen} OR EXISTS (SELECT 1 FROM customers c WHERE c.store_id = s.id))`,
        { replacements: [LEGACY_STORE_SLUG, slug, LEGACY_STORE_SLUG], type: QueryTypes.SELECT },
    );
    return shop ?? null;
};

/** Read apart from the shop itself, because every call to a shop finds the shop and only the first one draws the page. */
export const createShopPageReader = (persistence: V2Persistence): ShopPageReader => async (storeId) => {
    const [live] = await persistence.sequelize.query<{ name: string; solution: Solution; revision: string; config: unknown }>(
        `SELECT s.name, p.code AS solution, CAST(r.id AS TEXT) AS revision, r.config
         FROM stores s JOIN industry_profiles p ON p.id = s.industry_profile_id JOIN storefronts f ON f.store_id = s.id
         JOIN storefront_revisions r ON r.store_id = f.store_id AND r.id = f.live_revision_id WHERE s.id = ?`,
        { replacements: [storeId], type: QueryTypes.SELECT },
    );
    if (!live) return null;
    const page = readPage(live.solution, live.config);
    if (!page) reportDependencyFailure("stores.page", new Error(`Revision ${live.revision} cannot be read`));
    return withPageImages(persistence, storeId, page ?? plainPage(live.solution, live.name));
};

/** Finds a shop in any state, for the people who run it. */
export const createManagedShopFinder = (persistence: V2Persistence): ManagedShopFinder => async (storeId) => {
    const [shop] = await persistence.sequelize.query<ManagedShop>(
        `${shops}, ${isOpen} AS open ${tables} WHERE s.id = ?`,
        { replacements: [LEGACY_STORE_SLUG, storeId], type: QueryTypes.SELECT },
    );
    return shop ?? null;
};
