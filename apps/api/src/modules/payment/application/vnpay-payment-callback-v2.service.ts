import { reportDependencyFailure } from "../../../observability/dependency-failure.js";
import type { EntityId } from "../../../shared/contracts/database-scalars.js";
import type { ShopGateways } from "./shop-gateways.js";
import type { VnPayCallback } from "./vnpay-gateway.port.js";

export type ApplyVnPayCallback = Extract<VnPayCallback, { kind: "verified" }>;
export type VnPayPaymentCallbackResult =
    | { kind: "processed" | "replayed"; paymentId: EntityId; status: "completed" | "failed" | "processing" }
    | { kind: "invalid_callback" | "payment_not_found" | "payment_mismatch" | "amount_mismatch"
        | "provider_transaction_conflict" | "provider_event_conflict" | "completed_conflict" | "callback_unavailable"; paymentId?: EntityId };

export interface VnPayPaymentCallbackV2Repository {
    apply: (callback: ApplyVnPayCallback) => Promise<VnPayPaymentCallbackResult>;
}

/** Verifies a provider callback before allowing the payment persistence port to mutate state. */
export class VnPayPaymentCallbackV2Service {
    constructor(private readonly dependencies: {
        gateways: Pick<ShopGateways, "verifyCallback">;
        repository: VnPayPaymentCallbackV2Repository;
    }) {}

    async handle(payload: Readonly<Record<string, string>>): Promise<VnPayPaymentCallbackResult> {
        try {
            const callback = await this.dependencies.gateways.verifyCallback(payload);
            if (callback.kind === "invalid") return { kind: "invalid_callback" };
            return await this.dependencies.repository.apply(callback);
        }
        catch (error) { reportDependencyFailure("payment.vnpay-payment-callback", error); return { kind: "callback_unavailable" }; }
    }
}
