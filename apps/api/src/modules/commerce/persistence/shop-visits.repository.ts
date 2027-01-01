import { QueryTypes } from "sequelize";
import type { V2Persistence } from "../../../database/v2/persistence.js";
import type { EntityId } from "../../../shared/contracts/database-scalars.js";
import type { StoreScope } from "../../stores/application/store-scope.js";
import { LEGACY_STORE_SLUG } from "../../stores/persistence/legacy-store.js";
import type { SalesQuery } from "../application/sales-report.service.js";
import { abandonmentPercent, sumVisits, type VisitStep } from "../application/shop-visits.js";

const zone = "AT TIME ZONE 'Asia/Ho_Chi_Minh'";
type Row = {
    start: string; first: string | null; tracked: boolean | null; visits: string | null; products: string | null;
    checkouts: string | null; orders: string | null; comparable: string | null;
};

export class ShopVisitsRepository {
    constructor(private readonly persistence: V2Persistence) {}

    async count({ storeId }: StoreScope, step: VisitStep) {
        // Recheck publication in the write itself, including the legacy address without a slug.
        const [, affected] = await this.persistence.sequelize.query(
            `INSERT INTO shop_visits (store_id, day, step, hits)
             SELECT s.id, (:at::timestamptz ${zone})::date, :step, 1
             FROM stores s LEFT JOIN storefronts f ON f.store_id = s.id
             WHERE s.id = :storeId AND s.status = 'active' AND (s.slug = :legacy OR f.live_revision_id IS NOT NULL)
             ON CONFLICT (store_id, day, step) DO UPDATE SET hits = shop_visits.hits + 1`,
            { type: QueryTypes.INSERT, replacements: { storeId, step, at: new Date(), legacy: LEGACY_STORE_SLUG } });
        return affected === 1;
    }

    async read({ storeId }: StoreScope, branchIds: readonly EntityId[] | null, { from, to, by }: SalesQuery) {
        // Aggregate separately: joining raw orders to the three step rows would multiply both counts.
        const rows = await this.persistence.sequelize.query<Row>(
            `WITH coverage AS (SELECT min(day) AS first FROM shop_visits WHERE store_id = :storeId),
             traffic AS (
                SELECT date_trunc('${by}', day::timestamp) AS start,
                    sum(hits) FILTER (WHERE step = 'visit') AS visits,
                    sum(hits) FILTER (WHERE step = 'product') AS products,
                    sum(hits) FILTER (WHERE step = 'checkout') AS checkouts
                FROM shop_visits WHERE store_id = :storeId AND day >= :from AND day < :to GROUP BY 1
             ), placed AS (
                SELECT date_trunc('${by}', o.created_at ${zone}) AS start, count(*) AS orders,
                    count(*) FILTER (WHERE o.created_at >= c.first::timestamp ${zone}) AS comparable
                FROM orders o CROSS JOIN coverage c WHERE o.store_id = :storeId AND o.channel = 'online'
                    AND o.created_at >= :from::timestamp ${zone} AND o.created_at < :to::timestamp ${zone}
                    ${branchIds ? "AND o.fulfillment_branch_id IN (:branchIds)" : ""}
                GROUP BY 1
             )
             SELECT to_char(p.start, 'YYYY-MM-DD') AS start, to_char(c.first, 'YYYY-MM-DD') AS first,
                c.first < p.start + interval '1 ${by}' AS tracked, t.visits, t.products, t.checkouts, o.orders, o.comparable
             FROM generate_series(:from::timestamp, :to::timestamp - interval '1 day', interval '1 ${by}') p(start)
             CROSS JOIN coverage c LEFT JOIN traffic t ON t.start = p.start LEFT JOIN placed o ON o.start = p.start
             ORDER BY p.start`,
            { type: QueryTypes.SELECT, replacements: { storeId, from, to, branchIds: [...branchIds ?? []] } });
        // Only shop-wide orders can be compared with shop-wide checkouts.
        const rate = branchIds === null ? abandonmentPercent : () => null;
        const periods = rows.map(row => {
            const visits = row.tracked ? Number(row.visits) : null;
            const productViews = row.tracked ? Number(row.products) : null;
            const checkouts = row.tracked ? Number(row.checkouts) : null;
            const onlineOrders = Number(row.orders), trackedOrders = Number(row.comparable);
            return { start: row.start, visits, productViews, checkouts, onlineOrders, trackedOrders,
                abandonmentPercent: rate(checkouts, trackedOrders) };
        });
        const totals = sumVisits(periods);
        return { from, to, by, firstRecordedOn: rows[0]!.first, orderScope: branchIds ? "branches" : "shop",
            ...totals, abandonmentPercent: rate(totals.checkouts, totals.trackedOrders), periods };
    }
}
