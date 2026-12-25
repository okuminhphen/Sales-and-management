import type { EntityId } from "../../../shared/contracts/database-scalars.js";
import type { ShopGateways } from "./shop-gateways.js";

export type VnPayPaymentReturnV2Result =
    | { kind: "awaiting_confirmation" | "payment_failed"; paymentId: EntityId }
    | { kind: "invalid_callback" };

/**
 * Browser return is deliberately presentation-only. VNPay IPN is the sole
 * path that persists provider events, so closing or replaying a browser does
 * not change payment state.
 */
export class VnPayPaymentReturnV2Service {
    constructor(private readonly dependencies: { gateways: Pick<ShopGateways, "verifyCallback"> }) {}

    async handle(payload: Readonly<Record<string, string>>): Promise<VnPayPaymentReturnV2Result> {
        const callback = await this.dependencies.gateways.verifyCallback(payload);
        if (callback.kind === "invalid") return { kind: "invalid_callback" };
        return { kind: callback.outcome === "failed" ? "payment_failed" : "awaiting_confirmation", paymentId: callback.paymentId };
    }
}
