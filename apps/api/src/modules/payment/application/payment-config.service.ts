import { serializeEntityId, type EntityId } from "../../../shared/contracts/database-scalars.js";
import { RequestProblem } from "../../../shared/http/data-endpoint.js";
import { hasStorePermission, type V2AccessContext } from "../../identity-access/application/access-context.js";
import type { StoreScope } from "../../stores/application/store-scope.js";

export type Merchant = { tmnCode: string; hashSecret: string };
/** "unreachable" is every answer that decides nothing. */
export type MerchantVerdict = "accepted" | "rejected" | "unreachable";
export type ActiveConfig = { tmnCode: string; verifiedAt: Date };
export interface PaymentConfigRepository {
    find: (scope: StoreScope) => Promise<ActiveConfig | null>;
    replace: (scope: StoreScope, merchant: Merchant & { actorAccountId: EntityId }) => Promise<ActiveConfig>;
    retire: (scope: StoreScope) => Promise<void>;
}
export type PaymentConfigView = {
    /** False when this server has no key to lock a secret with, so nobody can connect an account here. */
    available: boolean;
    /** Whose merchant takes the money of this shop now. Null: the shop takes no VNPay. */
    source: "shop" | "platform" | null;
    tmnCode: string | null;
    verifiedAt: string | null;
    /** What the owner gives VNPay, so that VNPay can tell this server about a payment. */
    ipnUrl: string;
};

/** The VNPay account of a shop. Its secret goes in and never comes out. */
export class PaymentConfigService {
    constructor(private readonly dependencies: {
        configs: PaymentConfigRepository; available: boolean; ipnUrl: string;
        usesPlatformMerchant: (scope: StoreScope) => Promise<boolean>;
        checkMerchant: (merchant: Merchant) => Promise<MerchantVerdict>;
    }) {}

    async read(context: V2AccessContext): Promise<PaymentConfigView> {
        this.requireOwner(context);
        return this.view(context, await this.dependencies.configs.find(context));
    }

    /** VNPay answers first. The database is never held open while it thinks. */
    async replace(context: V2AccessContext, merchant: Merchant): Promise<PaymentConfigView> {
        this.requireOwner(context);
        if (!this.dependencies.available) throw new RequestProblem(503, "PAYMENT_CONFIG_DISABLED");
        const verdict = await this.dependencies.checkMerchant(merchant);
        if (verdict === "rejected") throw new RequestProblem(422, "VNPAY_REJECTED");
        if (verdict !== "accepted") throw new RequestProblem(503, "VNPAY_UNREACHABLE");
        return this.view(context, await this.dependencies.configs.replace(context,
            { ...merchant, actorAccountId: serializeEntityId(context.accountId) }));
    }

    /** Payments that are already open still end with the account they started with. */
    async stop(context: V2AccessContext): Promise<PaymentConfigView> {
        this.requireOwner(context);
        await this.dependencies.configs.retire(context);
        return this.view(context, null);
    }

    private async view(scope: StoreScope, own: ActiveConfig | null): Promise<PaymentConfigView> {
        const { available, ipnUrl, usesPlatformMerchant } = this.dependencies;
        return { available, source: own ? "shop" : await usesPlatformMerchant(scope) ? "platform" : null,
            tmnCode: own?.tmnCode ?? null, verifiedAt: own?.verifiedAt.toISOString() ?? null, ipnUrl };
    }

    private requireOwner(context: V2AccessContext): void {
        if (!hasStorePermission(context, "payment.manage.global")) throw new RequestProblem(403, "FORBIDDEN");
    }
}
