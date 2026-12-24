/**
 * The shop a repository call may read or write. It is the first argument of every shop-owned repository method.
 * An access context is a valid scope: it was resolved for exactly one shop.
 */
export type StoreScope = Readonly<{ storeId: string }>;

/** What a request says about its shop. Only the shop router sets it, after it has found an open shop. */
export type ShopRequest = { storeScope?: StoreScope };

/** Resolves the shop of a public request that carries no access context. */
export type StoreScopeResolver = (request: ShopRequest) => Promise<StoreScope>;
