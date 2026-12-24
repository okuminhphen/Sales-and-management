import { QueryTypes, type Transaction } from "sequelize";
import type { V2Persistence } from "../../../database/v2/persistence.js";
import type { StoreScope, StoreScopeResolver } from "../application/store-scope.js";

/** The shop that owns all data from before multi-store. Addresses that name no shop belong to it. */
export const LEGACY_STORE_SLUG = "happyshop";

/** Address of a page of one shop on the web. Happyshop keeps the addresses it had before multi-store. */
export const shopPage = (slug: string, path: string): string => slug === LEGACY_STORE_SLUG ? path : `/s/${slug}${path}`;

export const legacyStoreId = async (persistence: V2Persistence, transaction?: Transaction): Promise<string> => {
    const [store] = await persistence.sequelize.query<{ id: string }>("SELECT id FROM stores WHERE slug = ?", {
        type: QueryTypes.SELECT, replacements: [LEGACY_STORE_SLUG], transaction,
    });
    if (!store) throw new Error("Database V2 is missing the happyshop store.");
    return store.id;
};

/** The shop in the path, or happyshop. That id never changes, so only a successful lookup is kept. */
export const createStoreScopeResolver = (persistence: V2Persistence): StoreScopeResolver => {
    let happyshop: StoreScope | undefined;
    return async (request) => request.storeScope ?? (happyshop ??= { storeId: await legacyStoreId(persistence) });
};
