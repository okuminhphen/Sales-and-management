import { Router } from "express";
import { OrderQueryV2Service } from "../modules/commerce/application/order-query-v2.service.js";
import { SequelizeOrderQueryV2Repository } from "../modules/commerce/persistence/order-query-v2.repository.js";
import { PaymentStatusV2Service } from "../modules/payment/application/payment-status-v2.service.js";
import { SequelizePaymentStatusV2Repository } from "../modules/payment/persistence/payment-status-v2.repository.js";
import { createPaymentStatusV2Router } from "../modules/payment/interfaces/http/payment-status-v2.routes.js";
import { env } from "../config/env.js";
import type { V2Persistence } from "../database/v2/persistence.js";
import { VnPayGatewayV2 } from "../infrastructure/payment/vnpay-gateway-v2.js";
import { createV2AuthMiddleware } from "../modules/identity-access/interfaces/http/v2-auth.middleware.js";
import { SequelizeV2AccessContextRepository } from "../modules/identity-access/persistence/v2-access-context.repository.js";
import { PaymentMethodV2Service } from "../modules/payment/application/payment-method-v2.service.js";
import type { VnPayGatewayPort } from "../modules/payment/application/vnpay-gateway.port.js";
import { VnPayAttemptV2Service } from "../modules/payment/application/vnpay-attempt-v2.service.js";
import { VnPayPaymentCallbackV2Service } from "../modules/payment/application/vnpay-payment-callback-v2.service.js";
import { VnPayPaymentRequestV2Service } from "../modules/payment/application/vnpay-payment-request-v2.service.js";
import { VnPayPaymentReturnV2Service } from "../modules/payment/application/vnpay-payment-return-v2.service.js";
import { createPaymentMethodV2Router } from "../modules/payment/interfaces/http/payment-method-v2.routes.js";
import { createVnPayPaymentV2Router } from "../modules/payment/interfaces/http/vnpay-payment-v2.routes.js";
import { SequelizePaymentMethodV2Repository } from "../modules/payment/persistence/payment-method-v2.repository.js";
import { SequelizeVnPayAttemptV2Repository } from "../modules/payment/persistence/vnpay-attempt-v2.repository.js";
import { SequelizeVnPayPaymentCallbackV2Repository } from "../modules/payment/persistence/vnpay-payment-callback-v2.repository.js";
import { createStoreScopeResolver, shopPage } from "../modules/stores/persistence/legacy-store.js";
import { rateLimit } from "../middlewares/rateLimit.js";
import { VnPayQueryClient } from "../infrastructure/payment/vnpay-query.js";
import { PaymentConfigService, type Merchant, type MerchantVerdict } from "../modules/payment/application/payment-config.service.js";
import { ShopGateways } from "../modules/payment/application/shop-gateways.js";
import { createPaymentConfigRouter } from "../modules/payment/interfaces/http/payment-config.routes.js";
import { SequelizePaymentConfigRepository } from "../modules/payment/persistence/payment-config.repository.js";
import { actorOf } from "../modules/stores/interfaces/http/studio.routes.js";
import { RefundService } from "../modules/payment/application/refund.service.js";
import { createRefundRouter } from "../modules/payment/interfaces/http/refund.routes.js";
import { SequelizeRefundRepository } from "../modules/payment/persistence/refund.repository.js";
import { SecretBox } from "../security/secret-box.js";
import type { V2HttpAuditWriter } from "../observability/v2-http-audit.js";

const connect = (merchant: Merchant): VnPayGatewayPort =>
    new VnPayGatewayV2({ ...merchant, paymentUrl: env.VNP_URL, returnUrl: env.VNP_RETURN_URL });
const configuredGateway = (): VnPayGatewayPort | undefined => env.VNP_TMN_CODE && env.VNP_HASH_SECRET
    ? connect({ tmnCode: env.VNP_TMN_CODE, hashSecret: env.VNP_HASH_SECRET }) : undefined;
const configuredBox = (): SecretBox | null => SecretBox.fromKeys(env.PAYMENT_CONFIG_KEY);

/** One set for checkout and payments, so that what a shop offers is what it can sign. */
export const createShopGateways = (persistence: V2Persistence, { platform = configuredGateway(), secretBox = configuredBox() }: {
    platform?: VnPayGatewayPort; secretBox?: SecretBox | null } = {}): ShopGateways => {
    const happyshop = createStoreScopeResolver(persistence);
    return new ShopGateways({ merchants: new SequelizePaymentConfigRepository(persistence, secretBox), platform, connect,
        ownsPlatformMerchant: async ({ storeId }) => (await happyshop({})).storeId === storeId });
};

/** Every shop shares these routes. Which merchant signs and verifies depends on the shop and on the payment. */
export const createPaymentV2Router = (dependencies: {
    persistence: V2Persistence;
    gateways: ShopGateways;
    secretBox?: SecretBox | null;
    checkMerchant?: (merchant: Merchant) => Promise<MerchantVerdict>;
    audit?: V2HttpAuditWriter;
}): Router => {
    const { persistence, audit, gateways, secretBox = configuredBox() } = dependencies;
    const auth = createV2AuthMiddleware({
        accessContexts: new SequelizeV2AccessContextRepository(persistence),
    });
    const router = Router();
    router.use(createPaymentMethodV2Router({
        auth,
        methods: new PaymentMethodV2Service({ repository: new SequelizePaymentMethodV2Repository(persistence) }),
    }));

    router.use(createPaymentStatusV2Router({ auth, store: createStoreScopeResolver(persistence), takesVnPay: gateways.takesVnPay, status: new PaymentStatusV2Service({
        orders: new OrderQueryV2Service({ repository: new SequelizeOrderQueryV2Repository(persistence) }),
        repository: new SequelizePaymentStatusV2Repository(persistence),
    }) }));
    router.use(createPaymentConfigRouter({ auth, audit,
        limit: rateLimit({ keyPrefix: "rate-limit:payment-config", maxRequests: 10, windowSeconds: 3_600, keyGenerator: actorOf }),
        configs: new PaymentConfigService({
            configs: new SequelizePaymentConfigRepository(persistence, secretBox), available: secretBox !== null,
            // VNPay reaches this server at the address it already sends customers back to.
            ipnUrl: new URL("vnpay/ipn", env.VNP_RETURN_URL).href,
            usesPlatformMerchant: gateways.usesPlatformMerchant,
            checkMerchant: dependencies.checkMerchant ?? ((merchant) => new VnPayQueryClient({ url: env.VNP_API_URL }).checkMerchant(merchant)),
        }) }));
    router.use(createRefundRouter({ auth, audit, refunds: new RefundService({ refunds: new SequelizeRefundRepository(persistence) }) }));
    router.use(createVnPayPaymentV2Router({
        auth,
        audit,
        requests: new VnPayPaymentRequestV2Service({
            attempts: new VnPayAttemptV2Service({
                repository: new SequelizeVnPayAttemptV2Repository(persistence), gateways,
            }),
            gateways,
        }),
        returns: new VnPayPaymentReturnV2Service({ gateways }),
        browserRedirect: {
            url: env.FRONTEND_URL.split(",")[0].trim(),
            orderForReturn: async paymentId => {
                const order = await new SequelizePaymentStatusV2Repository(persistence).orderForVnPayPayment(paymentId);
                return order && { orderId: order.orderId, page: shopPage(order.storeSlug, "/payment-status") };
            },
        },
        callbacks: new VnPayPaymentCallbackV2Service({
            gateways,
            repository: new SequelizeVnPayPaymentCallbackV2Repository(persistence),
        }),
    }));
    return router;
};
