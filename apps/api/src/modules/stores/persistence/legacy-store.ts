import { QueryTypes, type Transaction } from "sequelize";
import type { V2Persistence } from "../../../database/v2/persistence.js";
import type { StoreScopeResolver } from "../application/store-scope.js";

/** The shop that owns all data from before multi-store. Routes without a shop in their path act on it. */
export const LEGACY_STORE_SLUG = "happyshop";

export const legacyStoreId = async (persistence: V2Persistence, transaction?: Transaction): Promise<string> => {
    const [store] = await persistence.sequelize.query<{ id: string }>("SELECT id FROM stores WHERE slug = ?", {
        type: QueryTypes.SELECT, replacements: [LEGACY_STORE_SLUG], transaction,
    });
    if (!store) throw new Error("Database V2 is missing the happyshop store.");
    return store.id;
};

/** Scope of the public routes that name no shop. The id never changes, so only a successful lookup is kept. */
export const createLegacyStoreScope = (persistence: V2Persistence): StoreScopeResolver => {
    let scope: { storeId: string } | undefined;
    return async () => scope ??= { storeId: await legacyStoreId(persistence) };
};
