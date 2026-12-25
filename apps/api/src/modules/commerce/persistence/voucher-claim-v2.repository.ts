import { QueryTypes, type Transaction } from "sequelize";
import type { V2Persistence } from "../../../database/v2/persistence.js";
import {
    serializeDatabaseEntityId, serializeMoney, type EntityId, type Money,
} from "../../../shared/contracts/database-scalars.js";
import type { StoreScope } from "../../stores/application/store-scope.js";
import { VoucherTerms, type VoucherRefusal } from "./voucher-terms.js";

type OrderRow = {
    id: unknown; customerId: unknown | null; branchId: unknown; channel: string;
    status: string; fulfillmentStatus: string; currency: string;
    subtotalAmount: string; discountAmount: string;
};
type RedemptionRow = {
    id: unknown; voucherId: unknown; status: string; discountAmount: string;
    voucherCodeSnapshot: string;
};

export type VoucherClaimV2Result =
    | { kind: "claimed" | "replayed"; redemptionId: EntityId; discountAmount: Money }
    | { kind: "order_not_eligible" | "order_already_has_voucher" | "voucher_not_eligible"
        | "discount_mismatch" | "quota_exhausted" | "customer_quota_exhausted" };

const refused: Record<VoucherRefusal, "voucher_not_eligible" | "quota_exhausted" | "customer_quota_exhausted"> = {
    not_usable: "voucher_not_eligible", below_minimum: "voucher_not_eligible", branch_excluded: "voucher_not_eligible",
    used_up: "quota_exhausted", already_used: "customer_quota_exhausted" };

/** An inner operation: checkout owns the outer transaction and must retry it as a unit. */
export class SequelizeVoucherClaimV2Repository {
    constructor(private readonly persistence: V2Persistence, private readonly transaction: Transaction) {}

    async claim(scope: StoreScope, input: { orderId: EntityId; code: string }): Promise<VoucherClaimV2Result> {
        if (typeof input.code !== "string" || input.code.length === 0 || input.code.length > 50
            || input.code.trim() !== input.code) return { kind: "voucher_not_eligible" };
        const sql = this.persistence.sequelize;
        const order = (await sql.query<OrderRow>(
            `SELECT id, customer_id AS "customerId", fulfillment_branch_id AS "branchId", channel,
                    status, fulfillment_status AS "fulfillmentStatus", currency,
                    subtotal_amount AS "subtotalAmount", discount_amount AS "discountAmount"
             FROM orders WHERE id = ? AND store_id = ? FOR UPDATE`,
            { replacements: [input.orderId, scope.storeId], transaction: this.transaction, type: QueryTypes.SELECT },
        ))[0];
        if (!order || order.status !== "pending" || order.fulfillmentStatus !== "unfulfilled"
            || order.currency !== "VND") return { kind: "order_not_eligible" };

        const terms = new VoucherTerms(this.persistence, this.transaction);
        const voucher = await terms.find(scope, input.code);
        if (!voucher) return { kind: "voucher_not_eligible" };
        const voucherId = voucher.id;
        // Lock order -> voucher -> redemption. The current read also sees a
        // concurrent committed claim even if checkout has an older snapshot.
        const prior = (await sql.query<RedemptionRow>(
            `SELECT id, voucher_id AS "voucherId", status, discount_amount AS "discountAmount",
                    voucher_code_snapshot AS "voucherCodeSnapshot"
             FROM voucher_redemptions WHERE store_id = ? AND order_id = ? FOR UPDATE`,
            { replacements: [scope.storeId, input.orderId], transaction: this.transaction, type: QueryTypes.SELECT },
        ))[0];
        if (prior) {
            if (prior.voucherCodeSnapshot !== input.code
                || serializeDatabaseEntityId(prior.voucherId) !== voucherId || prior.status !== "reserved"
                || serializeMoney(prior.discountAmount) !== serializeMoney(order.discountAmount)) {
                return { kind: "order_already_has_voucher" };
            }
            return { kind: "replayed", redemptionId: serializeDatabaseEntityId(prior.id),
                discountAmount: serializeMoney(prior.discountAmount) };
        }

        const customerId = order.customerId === null ? null : serializeDatabaseEntityId(order.customerId);
        const applied = await terms.apply(scope, voucher, { subtotalAmount: order.subtotalAmount, channel: order.channel,
            branchId: serializeDatabaseEntityId(order.branchId), customerId });
        if ("refusal" in applied) return { kind: refused[applied.refusal] };
        const { discountAmount } = applied;
        if (discountAmount !== serializeMoney(order.discountAmount)) return { kind: "discount_mismatch" };
        await sql.query(
            `INSERT INTO voucher_redemptions (store_id, voucher_id, order_id, customer_id,
                voucher_code_snapshot, discount_amount, status, reserved_at)
             VALUES (?, ?, ?, ?, ?, ?, 'reserved', statement_timestamp())`,
            { replacements: [scope.storeId, voucherId, input.orderId, customerId, voucher.code, discountAmount],
                transaction: this.transaction },
        );
        const created = (await sql.query<{ id: unknown }>(
            "SELECT id FROM voucher_redemptions WHERE store_id = ? AND order_id = ?",
            { replacements: [scope.storeId, input.orderId], transaction: this.transaction, type: QueryTypes.SELECT },
        ))[0];
        if (!created) throw new Error("Voucher claim insert could not be read back.");
        return { kind: "claimed", redemptionId: serializeDatabaseEntityId(created.id), discountAmount };
    }
}
