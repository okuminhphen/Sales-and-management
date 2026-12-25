import { reportDependencyFailure } from "../../../observability/dependency-failure.js";
import type { EntityId } from "../../../shared/contracts/database-scalars.js";
import type { StoreScope } from "../../stores/application/store-scope.js";
import type { Merchant } from "./payment-config.service.js";
import type { VnPayCallback, VnPayGatewayPort } from "./vnpay-gateway.port.js";

/** The merchant a payment was signed with. `configId` is null for the merchant in the environment. */
export type SigningMerchant = { configId: EntityId | null; gateway: VnPayGatewayPort };
/** Reading a merchant opens its secret, so it fails when the server lost the key. */
export type StoredMerchant = { configId: EntityId; open: () => Merchant };
export interface MerchantReader {
    active: (scope: StoreScope) => Promise<StoredMerchant | null>;
    byId: (scope: StoreScope, configId: EntityId) => Promise<StoredMerchant | null>;
    /** The merchant of a payment in any shop. `configId` null means the environment, no result means no such payment. */
    ofPayment: (paymentId: string) => Promise<{ merchant: StoredMerchant | null } | null>;
    byCode: (tmnCode: string) => Promise<StoredMerchant[]>;
}

/**
 * Decides which VNPay merchant speaks for a shop. The merchant in the environment belongs to happyshop. No other shop
 * may borrow it, or the money of its customers would go to somebody else.
 */
export class ShopGateways {
    constructor(private readonly dependencies: {
        merchants: MerchantReader;
        platform: VnPayGatewayPort | undefined;
        ownsPlatformMerchant: (scope: StoreScope) => Promise<boolean>;
        connect: (merchant: Merchant) => VnPayGatewayPort;
    }) {}

    /** What a new payment of this shop is signed with. Null when the shop cannot take VNPay. */
    async current(scope: StoreScope): Promise<SigningMerchant | null> {
        const { merchants, platform } = this.dependencies;
        const own = await merchants.active(scope);
        if (own) {
            try { return this.connect(own); }
            // Never the merchant of the platform instead: the shop chose where its money goes.
            catch (error) { reportDependencyFailure("payment.shop-merchant", error); return null; }
        }
        return platform && await this.usesPlatformMerchant(scope) ? { configId: null, gateway: platform } : null;
    }

    /** True for the shop that takes money with the merchant in the environment while it has no own one. */
    usesPlatformMerchant = async (scope: StoreScope): Promise<boolean> =>
        this.dependencies.platform !== undefined && await this.dependencies.ownsPlatformMerchant(scope);

    takesVnPay = async (scope: StoreScope): Promise<boolean> => (await this.current(scope)) !== null;

    /** What an existing payment was signed with, whatever the shop uses now. */
    async signerOf(scope: StoreScope, configId: EntityId | null): Promise<VnPayGatewayPort> {
        const merchant = configId === null ? null : await this.dependencies.merchants.byId(scope, configId);
        if (configId !== null && !merchant) throw new Error("The merchant of a payment is missing.");
        return this.of(merchant);
    }

    /** Believes a message only when the merchant of that very payment signed it. */
    async verifyCallback(payload: Readonly<Record<string, string>>): Promise<VnPayCallback> {
        const paymentId = /^V2([1-9]\d{0,18})$/.exec(payload.vnp_TxnRef ?? "")?.[1];
        const payment = paymentId === undefined ? null : await this.dependencies.merchants.ofPayment(paymentId);
        if (payment) return this.of(payment.merchant).verifyCallback(payload);
        // There is no such payment. VNPay wants to hear that, and only VNPay can sign the question.
        const { platform, merchants } = this.dependencies;
        let answer: VnPayCallback = { kind: "invalid", reason: "invalid_signature" };
        const candidates = [...(platform ? [platform] : []),
            ...(await merchants.byCode(payload.vnp_TmnCode ?? "")).map((merchant) => this.connect(merchant).gateway)];
        for (const gateway of candidates) {
            answer = gateway.verifyCallback(payload);
            if (answer.kind === "verified") break;
        }
        return answer;
    }

    private of(merchant: StoredMerchant | null): VnPayGatewayPort {
        if (merchant) return this.connect(merchant).gateway;
        if (!this.dependencies.platform) throw new Error("The merchant in the environment is missing.");
        return this.dependencies.platform;
    }

    private connect({ configId, open }: StoredMerchant): SigningMerchant {
        return { configId, gateway: this.dependencies.connect(open()) };
    }
}
