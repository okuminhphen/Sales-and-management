import { QueryTypes, type Transaction } from "sequelize";
import type { V2Persistence } from "../../../database/v2/persistence.js";
import { serializeDatabaseEntityId, serializeMoney, type EntityId, type Money } from "../../../shared/contracts/database-scalars.js";
import type { StoreScope } from "../../stores/application/store-scope.js";
import { calculateVoucherDiscountV2 } from "../application/voucher-pricing-v2.js";

export type Voucher = {
    id: EntityId; code: string; discountType: "fixed" | "percent"; discountValue: string; minOrderAmount: string; maxDiscountAmount: string | null;
    usageLimit: number | null; perCustomerLimit: number | null; appliesToChannel: string; branchScope: string; usable: boolean; updatedAt: Date;
};
/** Why a code does not work. A code that does not exist, is switched off or is out of its dates looks the same from outside. */
export type VoucherRefusal = "not_usable" | "below_minimum" | "branch_excluded" | "used_up" | "already_used";
/** The branch is null until the customer chooses one. */
export type VoucherUse = { subtotalAmount: string; channel: string; branchId: EntityId | null; customerId: EntityId | null };

const scaled = (value: string): bigint => BigInt(serializeMoney(value).replace(".", ""));

/**
 * The rules of a voucher, for a quote and for the order itself. An order passes its transaction, and then every row
 * read here stays locked, so two orders cannot both take the last use.
 */
export class VoucherTerms {
    constructor(private readonly persistence: V2Persistence, private readonly transaction?: Transaction) {}

    private rows<T extends object>(sql: string, replacements: unknown[]): Promise<T[]> {
        return this.persistence.sequelize.query<T>(sql, { replacements, transaction: this.transaction, type: QueryTypes.SELECT });
    }

    private get lock(): string { return this.transaction ? "FOR UPDATE" : ""; }

    async find(scope: StoreScope, code: string): Promise<Voucher | null> {
        const [voucher] = await this.rows<Voucher>(
            `SELECT id, code, discount_type AS "discountType", discount_value AS "discountValue", min_order_amount AS "minOrderAmount",
                max_discount_amount AS "maxDiscountAmount", usage_limit AS "usageLimit", per_customer_limit AS "perCustomerLimit",
                updated_at AS "updatedAt", applies_to_channel AS "appliesToChannel", branch_scope AS "branchScope",
                (status = 'active' AND starts_at <= statement_timestamp() AND ends_at > statement_timestamp()) AS usable
             FROM vouchers WHERE code = ? AND store_id = ? ${this.lock}`, [code, scope.storeId]);
        return voucher ? { ...voucher, id: serializeDatabaseEntityId(voucher.id) } : null;
    }

    async apply(scope: StoreScope, voucher: Voucher | null, use: VoucherUse): Promise<{ discountAmount: Money } | { refusal: VoucherRefusal }> {
        if (!voucher?.usable || (voucher.appliesToChannel !== "all" && voucher.appliesToChannel !== use.channel)) return { refusal: "not_usable" };
        if (scaled(use.subtotalAmount) < scaled(voucher.minOrderAmount)) return { refusal: "below_minimum" };
        if (voucher.branchScope === "selected") {
            if (use.branchId !== null && (await this.rows("SELECT branch_id FROM voucher_branches WHERE store_id = ? AND voucher_id = ? AND branch_id = ?",
                [scope.storeId, voucher.id, use.branchId])).length === 0) return { refusal: "branch_excluded" };
        } else if (voucher.branchScope !== "all") return { refusal: "not_usable" };
        const discountAmount = calculateVoucherDiscountV2({ subtotal: use.subtotalAmount, discountType: voucher.discountType,
            discountValue: voucher.discountValue, maxDiscountAmount: voucher.maxDiscountAmount });
        if (discountAmount === "0.0000") return { refusal: "not_usable" };
        if (voucher.usageLimit !== null && await this.uses(scope, voucher.id) >= voucher.usageLimit) return { refusal: "used_up" };
        if (voucher.perCustomerLimit !== null) {
            if (use.customerId === null) return { refusal: "not_usable" };
            if (await this.uses(scope, voucher.id, use.customerId) >= voucher.perCustomerLimit) return { refusal: "already_used" };
        }
        return { discountAmount };
    }

    private async uses(scope: StoreScope, voucherId: EntityId, customerId?: EntityId): Promise<number> {
        const [row] = await this.rows<{ total: string }>(
            `SELECT COUNT(*) AS total FROM (SELECT id FROM voucher_redemptions WHERE store_id = ? AND voucher_id = ?
                ${customerId ? "AND customer_id = ?" : ""} AND status IN ('reserved', 'redeemed') ${this.lock}) AS taken`,
            [scope.storeId, voucherId, ...(customerId ? [customerId] : [])]);
        return Number(row!.total);
    }
}
