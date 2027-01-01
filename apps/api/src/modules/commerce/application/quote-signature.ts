import { createHmac, timingSafeEqual } from "node:crypto";
import type { EntityId } from "../../../shared/contracts/database-scalars.js";
import type { Prices } from "./checkout.contract.js";

const QUOTE_MS = 15 * 60_000;

export type QuoteTerms = { storeId: string; customerId: EntityId; branchId: EntityId; voucherCode: string | null; prices: Prices };

/**
 * A quote is a signature over the amounts the customer saw, so nothing about it is stored. Placing an order reads the
 * amounts again and signs them again: another signature means another price, or a quote made for something else.
 */
export class QuoteSigner {
    private readonly key: Buffer;

    /** The key is derived, so a quote can never pass for another signature made with the same secret. */
    constructor(secret: string, private readonly now: () => Date = () => new Date()) {
        this.key = createHmac("sha256", secret).update("checkout-quote:v1").digest();
    }

    expiry(): Date {
        return new Date(Math.floor((this.now().getTime() + QUOTE_MS) / 1000) * 1000);
    }

    sign(terms: QuoteTerms, expiresAt: Date): string {
        const { storeId, customerId, branchId, voucherCode, prices } = terms;
        const seen = prices.lines.map(({ variantId, quantity, unitPrice, lineTotal }) => [variantId, quantity, unitPrice, lineTotal])
            .sort(([a], [b]) => a! < b! ? -1 : 1);
        const seconds = Math.floor(expiresAt.getTime() / 1000);
        const words = JSON.stringify([seconds, storeId, customerId, branchId, voucherCode, prices.discountAmount, prices.totalAmount, seen,
            ...(voucherCode ? [prices.voucherUpdatedAt] : [])]);
        return `${seconds}.${createHmac("sha256", this.key).update(words).digest("base64url")}`;
    }

    check(token: string, terms: QuoteTerms): "valid" | "expired" | "changed" {
        const expiresAt = new Date(Number(token.split(".")[0]) * 1000);
        if (!(expiresAt.getTime() > this.now().getTime())) return "expired";
        const [given, expected] = [Buffer.from(token), Buffer.from(this.sign(terms, expiresAt))];
        return given.length === expected.length && timingSafeEqual(given, expected) ? "valid" : "changed";
    }
}
