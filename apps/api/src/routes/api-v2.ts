import { readRenewableSession, verifyV2AccessToken } from "../security/v2-access-token.js";
import { Router } from "express";
import type { V2Persistence } from "../database/v2/persistence.js";
import type { CatalogMediaCleanupLog } from "../modules/catalog/application/catalog-media-cleanup-log.js";
import type { CatalogMediaProvider } from "../modules/catalog/application/catalog-media-provider.js";
import type { Merchant, MerchantVerdict } from "../modules/payment/application/payment-config.service.js";
import type { SecretBox } from "../security/secret-box.js";
import type { VnPayGatewayPort } from "../modules/payment/application/vnpay-gateway.port.js";
import type { V2HttpAuditWriter } from "../observability/v2-http-audit.js";
import { createChatbotRouter } from "../modules/chatbot/chatbot.routes.js";
import { createRecommendationProxyRouter } from "../modules/chatbot/recommendation-proxy.routes.js";
import { createAddressRouter } from "../modules/address/address.routes.js";
import { createV2AuthMiddleware } from "../modules/identity-access/interfaces/http/v2-auth.middleware.js";
import { SequelizeV2AccessContextRepository } from "../modules/identity-access/persistence/v2-access-context.repository.js";
import { createCatalogCommerceV2Router } from "./catalog-commerce-v2.js";
import { createCatalogV2Router } from "./catalog-v2.js";
import { createConversationV2Router } from "./conversation-v2.js";
import { createIdentityV2Router } from "./identity-v2.js";
import { createInventoryV2Router } from "./inventory-v2.js";
import { createInventoryTransferV2Router } from "./inventory-transfer-v2.js";
import { createNotificationV2Router } from "./notification-v2.js";
import { createOrderV2Router } from "./order-v2.js";
import { visitCollector, visitReport } from "../modules/commerce/interfaces/http/shop-visits.routes.js";
import { ShopVisitsRepository } from "../modules/commerce/persistence/shop-visits.repository.js";
import { createPaymentV2Router, createShopGateways } from "./payment-v2.js";
import { createBehaviorV2Router } from "./behavior-v2.js";
import { rateLimit } from "../middlewares/rateLimit.js";
import { env } from "../config/env.js";
import { createStoreScopeResolver } from "../modules/stores/persistence/legacy-store.js";
import { createShopRouter } from "../modules/stores/interfaces/http/shop.routes.js";
import { createPlatformRouter } from "../modules/stores/interfaces/http/platform.routes.js";
import { HttpStoreDesigner } from "../modules/store-builder/infrastructure/http-store-designer.js";
import { createStoreAssistantRouter } from "../modules/store-builder/interfaces/http/store-assistant.routes.js";
import { DesignRepository } from "../modules/store-builder/persistence/design.repository.js";
import { CloudinaryCatalogMediaProvider } from "../modules/catalog/infrastructure/cloudinary-catalog-media.provider.js";
import { actorOf, createStudioRouter } from "../modules/stores/interfaces/http/studio.routes.js";
import { createStoreAdminRouter } from "../modules/stores/interfaces/http/store-admin.routes.js";
import { createManagedShopFinder, createOpenShopFinder, createShopPageReader } from "../modules/stores/persistence/open-shop.repository.js";
import { StudioRepository } from "../modules/stores/persistence/studio.repository.js";

/**
 * The primary HTTP composition for routes whose V2 implementations are complete.
 * Missing capabilities are deliberately not proxied to legacy persistence.
 */
export const createApiV2Router = (dependencies: {
    persistence: V2Persistence;
    mediaProvider?: CatalogMediaProvider;
    cleanupLog?: CatalogMediaCleanupLog;
    /** The merchant in the environment, which belongs to happyshop. */
    paymentGateway?: VnPayGatewayPort;
    secretBox?: SecretBox | null;
    checkMerchant?: (merchant: Merchant) => Promise<MerchantVerdict>;
    audit?: V2HttpAuditWriter;
}): Router => {
    const { persistence, audit } = dependencies;
    const router = Router();
    const accessContexts = new SequelizeV2AccessContextRepository(persistence);
    const auth = createV2AuthMiddleware({ accessContexts });
    const logoutAuth = createV2AuthMiddleware({ accessContexts,
        verifyToken: token => readRenewableSession(token) ?? verifyV2AccessToken(token) });
    const studio = new StudioRepository(persistence);
    if (env.V2_STORE_STUDIO_ENABLED) {
        router.use(createStudioRouter(auth, studio, dependencies.mediaProvider ?? new CloudinaryCatalogMediaProvider()));
        const designer = env.STORE_ASSISTANT_ENABLED ? new HttpStoreDesigner({ url: env.AI_SERVICE_URL, token: env.AI_INTERNAL_TOKEN }) : null;
        // Every question to the model costs money, so without Redis nobody may ask.
        router.use(createStoreAssistantRouter(auth, new DesignRepository(persistence, studio), designer,
            rateLimit({ keyPrefix: "rate-limit:store-intake", maxRequests: 5, windowSeconds: 3_600, failClosed: true, keyGenerator: actorOf })));
    }
    router.use(createPlatformRouter(auth, studio));
    /** One set of routes, reached by the public address of a shop, by its back-office address or, for happyshop, without a shop. */
    const api = Router();
    api.use(createIdentityV2Router({ persistence, audit }));
    api.use(createCatalogV2Router({ persistence, audit, mediaProvider: dependencies.mediaProvider }));
    api.use(createCatalogCommerceV2Router({ persistence, audit,
        mediaProvider: dependencies.mediaProvider, cleanupLog: dependencies.cleanupLog }));
    const { secretBox, checkMerchant } = dependencies;
    const gateways = createShopGateways(persistence, { platform: dependencies.paymentGateway, secretBox });
    api.use(createOrderV2Router(persistence, gateways));
    api.use(createInventoryV2Router(persistence, audit));
    api.use(createInventoryTransferV2Router({ persistence, audit }));
    api.use(createPaymentV2Router({ persistence, audit, gateways, secretBox, checkMerchant }));
    api.use(createBehaviorV2Router({ persistence, audit }));
    api.use(createNotificationV2Router({ persistence }));
    api.use(createConversationV2Router({ persistence }));
    const store = createStoreScopeResolver(persistence);
    const visits = new ShopVisitsRepository(persistence);
    api.use(visitReport(visits, auth));
    api.use(createChatbotRouter({ store }));
    api.use(createRecommendationProxyRouter({ store, auth }));
    api.use(createAddressRouter());
    // Preview requests share the admin router and must never reach the public counter.
    const storefront = visitCollector(visits, store);
    storefront.use(api);
    router.use(createShopRouter(createOpenShopFinder(persistence), createShopPageReader(persistence), storefront));
    router.use(createStoreAdminRouter({ auth, logoutAuth, find: createManagedShopFinder(persistence), api }));
    router.use(storefront);
    return router;
};
