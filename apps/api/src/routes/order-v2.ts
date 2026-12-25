import { Router } from "express";
import type { V2Persistence } from "../database/v2/persistence.js";
import { env } from "../config/env.js";
import { rateLimit } from "../middlewares/rateLimit.js";
import { CheckoutService } from "../modules/commerce/application/checkout.service.js";
import { QuoteSigner } from "../modules/commerce/application/quote-signature.js";
import { OrderLifecycleService } from "../modules/commerce/application/order-lifecycle.service.js";
import { OrderQueryV2Service } from "../modules/commerce/application/order-query-v2.service.js";
import { SalesReportService } from "../modules/commerce/application/sales-report.service.js";
import { VoucherDirectoryV2Service } from "../modules/commerce/application/voucher-directory-v2.service.js";
import { createCheckoutRouter } from "../modules/commerce/interfaces/http/checkout.routes.js";
import { createOrderLifecycleRouter } from "../modules/commerce/interfaces/http/order-lifecycle.routes.js";
import { createOrderReadV2Router } from "../modules/commerce/interfaces/http/order-read-v2.routes.js";
import { createShopOrdersRouter } from "../modules/commerce/interfaces/http/shop-orders.routes.js";
import { createVoucherDirectoryV2Router } from "../modules/commerce/interfaces/http/voucher-directory-v2.routes.js";
import { SequelizeCheckoutRepository } from "../modules/commerce/persistence/checkout.repository.js";
import { SequelizeOrderLifecycleRepository } from "../modules/commerce/persistence/order-lifecycle.repository.js";
import { SequelizeOrderQueryV2Repository } from "../modules/commerce/persistence/order-query-v2.repository.js";
import { SequelizeSalesReportRepository } from "../modules/commerce/persistence/sales-report.repository.js";
import { SequelizeVoucherDirectoryV2Repository } from "../modules/commerce/persistence/voucher-directory-v2.repository.js";
import { createV2AuthMiddleware } from "../modules/identity-access/interfaces/http/v2-auth.middleware.js";
import { SequelizeV2AccessContextRepository } from "../modules/identity-access/persistence/v2-access-context.repository.js";
import type { StoreScope } from "../modules/stores/application/store-scope.js";
import { actorOf } from "../modules/stores/interfaces/http/studio.routes.js";
import { createStoreScopeResolver } from "../modules/stores/persistence/legacy-store.js";
import { createManagedShopFinder } from "../modules/stores/persistence/open-shop.repository.js";

/** V2-only composition. The legacy app does not mount this before the cutover. */
export const createOrderV2Router = (persistence: V2Persistence, { takesVnPay }: { takesVnPay: (scope: StoreScope) => Promise<boolean> }): Router => {
    const router = Router();
    const auth = createV2AuthMiddleware({
        accessContexts: new SequelizeV2AccessContextRepository(persistence),
    });
    router.use(createVoucherDirectoryV2Router(new VoucherDirectoryV2Service(
        new SequelizeVoucherDirectoryV2Repository(persistence),
    ), createStoreScopeResolver(persistence)));
    const orders = new OrderQueryV2Service({ repository: new SequelizeOrderQueryV2Repository(persistence) });
    router.use(createOrderReadV2Router({ auth, query: orders }));
    router.use(createShopOrdersRouter({ auth, orders, reports: new SalesReportService({ reports: new SequelizeSalesReportRepository(persistence) }) }));
    const findShop = createManagedShopFinder(persistence);
    router.use(createCheckoutRouter({ auth,
        limit: rateLimit({ keyPrefix: "rate-limit:checkout", maxRequests: 60, windowSeconds: 60, keyGenerator: actorOf }), checkout: new CheckoutService({ takesVnPay,
        checkout: new SequelizeCheckoutRepository(persistence), quotes: new QuoteSigner(env.JWT_SECRET),
        isOpen: async (storeId) => (await findShop(storeId))?.open === true }) }));
    router.use(createOrderLifecycleRouter({ auth,
        orders: new OrderLifecycleService({ orders: new SequelizeOrderLifecycleRepository(persistence) }) }));
    return router;
};
