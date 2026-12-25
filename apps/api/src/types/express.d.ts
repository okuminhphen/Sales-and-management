import type { StoreScope } from "../modules/stores/application/store-scope.js";

declare module "express-serve-static-core" {
    interface Request {
        requestId?: string;
        /** The shop named in the path. Empty means happyshop. */
        storeScope?: StoreScope;
        /** The shop was open once and no longer is. Its customers may still read what they bought. */
        shopClosed?: true;
    }
}

export {};
