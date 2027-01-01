import { z } from "zod";
import { serializeEntityId, type EntityId, type Money } from "../../../shared/contracts/database-scalars.js";

export const entityId = z.string().transform((value, context): EntityId => {
    try { return serializeEntityId(value); } catch { context.addIssue({ code: "custom", message: "invalid_id" }); return z.NEVER; }
});
const contact = (max: number) => z.string().trim().min(1).max(max);
/** Codes are stored in capitals and people type them as they like. */
const voucherCode = z.string().regex(/^[A-Za-z0-9_-]{1,50}$/).transform((code) => code.toUpperCase()).nullable();
const items = z.array(z.object({ variantId: entityId, quantity: z.number().int().min(1).max(2_147_483_647) }).strict()).min(1).max(100)
    .superRefine((lines, context) => lines.forEach(({ variantId }, index) => {
        if (lines.findIndex((line) => line.variantId === variantId) < index) context.addIssue({ code: "custom", path: [index], message: "duplicate_item" });
    }));

/** How an order is paid, chosen once. `none` is an order that costs nothing. See ADR-0006. */
export const paymentModes = ["cash_pickup", "vnpay", "none"] as const;
export type PaymentMode = typeof paymentModes[number];

/** No money and no customer: both are read by the server, never taken from the browser. */
export const quoteBody = z.object({ items, voucherCode, branchId: entityId.nullable() }).strict();
export const orderBody = z.object({
    checkoutKey: z.string().regex(/^[A-Za-z0-9._:-]{1,120}$/).transform((key) => key.toLowerCase()),
    quoteToken: z.string().regex(/^\d{10}\.[A-Za-z0-9_-]{43}$/),
    branchId: entityId, recipientName: contact(255), recipientPhone: contact(30),
    paymentMode: z.enum(paymentModes), voucherCode, items,
}).strict();

export type QuoteInput = z.output<typeof quoteBody>;
export type OrderInput = z.output<typeof orderBody>;
export type Buyer = { accountId: EntityId; customerId: EntityId };

export type PricedLine = { variantId: EntityId; quantity: number; unitPrice: Money; lineTotal: Money; discountAmount: Money };
export type Prices = { voucherUpdatedAt?: string; lines: readonly PricedLine[]; subtotalAmount: Money; discountAmount: Money; totalAmount: Money };
/** `missing` names the SKUs this branch cannot hand over in the asked quantity. It never says how many there are. */
export type PickupChoice = { id: EntityId; name: string; address: string; missing: readonly EntityId[] };
export type Quote = Omit<Prices, "lines" | "voucherUpdatedAt"> & {
    quoteToken: string | null; expiresAt: string; items: readonly Omit<PricedLine, "discountAmount">[];
    paymentModes: readonly PaymentMode[]; branches: readonly PickupChoice[];
};
