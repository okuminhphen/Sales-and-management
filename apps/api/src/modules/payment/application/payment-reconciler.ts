import { reportDependencyFailure } from "../../../observability/dependency-failure.js";
import type { EntityId, Money } from "../../../shared/contracts/database-scalars.js";
import type { StoreScope } from "../../stores/application/store-scope.js";
import type { Merchant } from "./payment-config.service.js";
import type { MerchantReader } from "./shop-gateways.js";
import type { VnPayFinding } from "./vnpay-gateway.port.js";
import type { ApplyVnPayCallback, VnPayPaymentCallbackV2Repository } from "./vnpay-payment-callback-v2.service.js";

export type UnsettledPayment = StoreScope & { id: EntityId; amount: Money; createdAt: Date; configId: EntityId | null };
export interface UnsettledPaymentRepository {
    /** Takes the next payment that is due in any shop, and puts it off so that nobody else asks at the same time. */
    claimNext: () => Promise<UnsettledPayment | null>;
}

/** Asks with the merchant that signed the payment, whatever the shop uses now. */
export const askWithItsMerchant = ({ merchants, platform, vnpay }: {
    merchants: Pick<MerchantReader, "byId">;
    platform: Merchant | null;
    vnpay: { find: (merchant: Merchant, payment: { id: string; createdAt: Date }) => Promise<VnPayFinding> };
}) => async (payment: UnsettledPayment): Promise<VnPayFinding> => {
    const merchant = payment.configId === null ? platform : (await merchants.byId(payment, payment.configId))?.open();
    if (!merchant) throw new Error("The merchant of a payment is missing.");
    return vnpay.find(merchant, payment);
};

/** After this long, a payment that VNPay calls unfinished will not be finished. Its page closed after 15 minutes. */
const GIVE_UP_AFTER_MS = 45 * 60_000;

/**
 * Asks VNPay what became of payments nobody reported. It writes the answer the way a callback does, so a late callback
 * changes nothing, and money that arrives after a "no" is still recorded.
 */
export class PaymentReconciler {
    constructor(private readonly dependencies: {
        payments: UnsettledPaymentRepository;
        callbacks: VnPayPaymentCallbackV2Repository;
        ask: (payment: UnsettledPayment) => Promise<VnPayFinding>;
        now?: () => number;
    }) {}

    /** Handles one payment. False when none is due. */
    async runOnce(): Promise<boolean> {
        const payment = await this.dependencies.payments.claimNext();
        if (!payment) return false;
        const finding = await this.dependencies.ask(payment).catch((error: unknown): VnPayFinding => {
            reportDependencyFailure("payment.reconcile", error);
            return { kind: "unknown" };
        });
        const settled = this.settle(payment, finding);
        if (settled) await this.dependencies.callbacks.apply(settled);
        return true;
    }

    private settle({ id, amount, createdAt }: UnsettledPayment, finding: VnPayFinding): ApplyVnPayCallback | null {
        const transactionReference = `V2${id}`;
        const fact = { kind: "verified" as const, paymentId: id, transactionReference, amount };
        if (finding.kind === "found" && finding.transactionStatus === "00") {
            // The same key as the callback of this transaction.
            return finding.amount === amount && finding.transactionId ? { ...fact, providerTransactionId: finding.transactionId, outcome: "completed",
                responseCode: "00", transactionStatus: "00", eventKey: `vnpay:${transactionReference}:${finding.transactionId}:00:00` } : null;
        }
        const answer = finding.kind === "missing" ? "91" : finding.kind === "found" ? finding.transactionStatus : null;
        const old = (this.dependencies.now?.() ?? Date.now()) - createdAt.getTime() >= GIVE_UP_AFTER_MS;
        if (answer !== "91" && answer !== "02" && !(answer === "01" && old)) return null;
        return { ...fact, providerTransactionId: null, outcome: "failed", responseCode: answer, transactionStatus: answer,
            eventKey: `vnpay:${transactionReference}:query:${answer}` };
    }
}
