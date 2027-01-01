import { QueryTypes, type Transaction } from "sequelize";
import type { V2Persistence } from "../../../database/v2/persistence.js";
import { retryV2Transaction } from "../../../database/v2/transaction-retry.js";
import { RequestProblem } from "../../../shared/http/data-endpoint.js";
import type { StoreScope } from "../../stores/application/store-scope.js";
import type { ShopVouchers, Voucher, VoucherChange, VoucherInput, VoucherQuery } from "../application/shop-vouchers.js";

const counted = "r.status IN ('reserved', 'redeemed')";
const projection = `
    SELECT v.id, v.code, v.description, v.discount_type AS "discountType", v.discount_value AS "discountValue",
        v.min_order_amount AS "minOrderAmount", v.max_discount_amount AS "maxDiscountAmount",
        v.usage_limit AS "usageLimit", v.per_customer_limit AS "perCustomerLimit", uses.n AS "usedCount",
        v.starts_at AS "startsAt", v.ends_at AS "endsAt", v.updated_at AS "updatedAt",
        CASE WHEN v.status = 'active' THEN 'active' ELSE 'inactive' END AS status,
        CASE WHEN v.status = 'expired' OR v.ends_at <= statement_timestamp() THEN 'ended'
             WHEN v.status <> 'active' THEN 'paused'
             WHEN uses.n >= v.usage_limit THEN 'used_up'
             WHEN v.starts_at > statement_timestamp() THEN 'scheduled'
             ELSE 'running' END AS state
    FROM vouchers v
    CROSS JOIN LATERAL (
        SELECT count(*)::int AS n FROM voucher_redemptions r
        WHERE r.store_id = v.store_id AND r.voucher_id = v.id AND ${counted}
    ) uses
    WHERE v.store_id = :storeId`;

type Row = Omit<Voucher, "startsAt" | "endsAt" | "updatedAt"> & { startsAt: Date; endsAt: Date; updatedAt: Date };
const voucher = ({ startsAt, endsAt, updatedAt, ...fields }: Row): Voucher => ({
    ...fields, startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(), updatedAt: updatedAt.toISOString(),
});

export class ShopVouchersRepository implements ShopVouchers {
    constructor(private readonly persistence: V2Persistence) {}

    async list({ storeId }: StoreScope, { page, limit, state, q }: VoucherQuery) {
        // One snapshot for the page and its total, including pages beyond the last row.
        const rows = await this.persistence.sequelize.query<Row & { total: number }>(
            `WITH matching AS (
                SELECT * FROM (${projection}
                    AND (:q = '' OR strpos(lower(v.code), lower(:q)) > 0 OR strpos(lower(v.description), lower(:q)) > 0)
                ) AS scoped WHERE :state = '' OR state = :state
            )
            SELECT p.*, totals.total FROM (SELECT count(*)::int AS total FROM matching) totals
            LEFT JOIN (SELECT * FROM matching ORDER BY id DESC LIMIT :limit OFFSET :offset) p ON true
            ORDER BY p.id DESC`,
            { type: QueryTypes.SELECT, replacements: { storeId, q, state, limit, offset: (page - 1) * limit } });
        const total = rows[0]!.total;
        const vouchers = rows.flatMap(({ total: _, ...row }) => row.id === null ? [] : [voucher(row)]);
        return { vouchers, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
    }

    create({ storeId }: StoreScope, input: VoucherInput) {
        return retryV2Transaction(() => this.persistence.inTransaction(async transaction => {
            const [row] = await this.persistence.sequelize.query<{ id: string }>(
                `INSERT INTO vouchers (store_id, code, description, discount_type, discount_value, min_order_amount,
                    max_discount_amount, usage_limit, per_customer_limit, starts_at, ends_at, applies_to_channel,
                    branch_scope, status, created_at, updated_at)
                 VALUES (:storeId, :code, :description, :discountType, :discountValue, :minOrderAmount,
                    :maxDiscountAmount, :usageLimit, :perCustomerLimit, :startsAt, :endsAt, 'all', 'all', 'active',
                    statement_timestamp(), statement_timestamp())
                 ON CONFLICT (store_id, code) DO NOTHING RETURNING id`,
                { type: QueryTypes.SELECT, transaction, replacements: { storeId, ...input } });
            if (!row) throw new RequestProblem(409, "VOUCHER_CODE_EXISTS");
            return this.read(storeId, row.id, transaction);
        }));
    }

    change({ storeId }: StoreScope, id: string, input: VoucherChange) {
        return retryV2Transaction(() => this.persistence.inTransaction(async transaction => {
            const db = this.persistence.sequelize;
            const options = { transaction, replacements: { storeId, id, ...input } };
            const [current] = await db.query<{ updated_at: Date }>(
                "SELECT updated_at FROM vouchers WHERE store_id = :storeId AND id = :id FOR UPDATE",
                { ...options, type: QueryTypes.SELECT });
            if (!current) throw new RequestProblem(404, "VOUCHER_NOT_FOUND");
            if (current.updated_at.getTime() !== Date.parse(input.updatedAt)) throw new RequestProblem(409, "VOUCHER_CHANGED");

            // Count in a new statement after acquiring the same lock as checkout, so a just-committed hold is visible.
            if (!("status" in input) && (input.usageLimit !== null || input.perCustomerLimit !== null)) {
                const [uses] = await db.query<{ used: number; peak: number }>(
                    `SELECT coalesce(sum(n), 0)::int AS used, coalesce(max(n) FILTER (WHERE customer_id IS NOT NULL), 0)::int AS peak
                     FROM (SELECT customer_id, count(*) AS n FROM voucher_redemptions r
                           WHERE r.store_id = :storeId AND r.voucher_id = :id AND ${counted} GROUP BY customer_id) customers`,
                    { ...options, type: QueryTypes.SELECT });
                if ((input.usageLimit !== null && input.usageLimit < uses!.used)
                    || (input.perCustomerLimit !== null && input.perCustomerLimit < uses!.peak))
                    throw new RequestProblem(409, "VOUCHER_LIMIT_BELOW_USED");
            }
            const changes = "status" in input ? "status = :status" : `
                description = :description, discount_type = :discountType, discount_value = :discountValue,
                min_order_amount = :minOrderAmount, max_discount_amount = :maxDiscountAmount,
                usage_limit = :usageLimit, per_customer_limit = :perCustomerLimit, starts_at = :startsAt, ends_at = :endsAt`;
            // updated_at is timestamptz(0). Two writes in the same second must still have distinct versions.
            await db.query(`UPDATE vouchers SET ${changes}, updated_at = greatest(statement_timestamp(), updated_at + interval '1 second')
                            WHERE store_id = :storeId AND id = :id`, options);
            return this.read(storeId, id, transaction);
        }));
    }

    private async read(storeId: string, id: string, transaction: Transaction) {
        const [row] = await this.persistence.sequelize.query<Row>(`${projection} AND v.id = :id`,
            { type: QueryTypes.SELECT, transaction, replacements: { storeId, id } });
        return voucher(row!);
    }
}
