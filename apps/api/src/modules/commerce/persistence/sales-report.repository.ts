import { QueryTypes } from "sequelize";
import type { V2Persistence } from "../../../database/v2/persistence.js";
import { serializeMoney, type EntityId } from "../../../shared/contracts/database-scalars.js";
import type { StoreScope } from "../../stores/application/store-scope.js";
import type { SalesQuery, SalesReport, SalesReportRepository } from "../application/sales-report.service.js";

const ZONE = "AT TIME ZONE 'Asia/Ho_Chi_Minh'";
type Row = { start: string; sales: string; orders: string; refunds: string; allSales: string; allOrders: string; allRefunds: string };
const amounts = (sales: string, orders: string, refunds: string) => ({ sales: serializeMoney(sales), orders: Number(orders), refunds: serializeMoney(refunds) });

export class SequelizeSalesReportRepository implements SalesReportRepository {
    constructor(private readonly persistence: V2Persistence) {}

    async read({ storeId }: StoreScope, branchIds: readonly EntityId[] | null, { from, to, by }: SalesQuery): Promise<SalesReport> {
        const period = (column: string) => `date_trunc('${by}', ${column} ${ZONE})`;
        const within = (column: string) => `${column} >= CAST(:from AS timestamp) ${ZONE} AND ${column} < CAST(:to AS timestamp) ${ZONE}`;
        const branch = branchIds ? "AND o.fulfillment_branch_id IN (:branchIds)" : "";
        const rows = await this.persistence.sequelize.query<Row>(
            `SELECT to_char(p.start, 'YYYY-MM-DD') AS start, COALESCE(s.amount, 0) AS sales, COALESCE(s.orders, 0) AS orders, COALESCE(b.amount, 0) AS refunds,
                COALESCE(sum(s.amount) OVER (), 0) AS "allSales", COALESCE(sum(s.orders) OVER (), 0) AS "allOrders", COALESCE(sum(b.amount) OVER (), 0) AS "allRefunds"
             FROM generate_series(CAST(:from AS timestamp), CAST(:to AS timestamp) - INTERVAL '1 DAY', INTERVAL '1 ${by}') AS p(start)
             LEFT JOIN (SELECT ${period("o.fulfilled_at")} AS start, sum(o.total_amount) AS amount, count(*) AS orders FROM orders o
                WHERE o.store_id = :storeId AND o.status = 'completed' AND ${within("o.fulfilled_at")} ${branch} GROUP BY 1) s ON s.start = p.start
             LEFT JOIN (SELECT ${period("r.completed_at")} AS start, sum(r.amount) AS amount FROM refunds r
                JOIN payments paid ON paid.store_id = r.store_id AND paid.id = r.payment_id JOIN orders o ON o.store_id = paid.store_id AND o.id = paid.order_id
                WHERE r.store_id = :storeId AND r.status = 'completed' AND ${within("r.completed_at")} ${branch} GROUP BY 1) b ON b.start = p.start
             ORDER BY p.start`,
            { replacements: { storeId, from, to, branchIds: [...branchIds ?? []] }, type: QueryTypes.SELECT });
        const [first] = rows;
        if (!first) throw new Error("A report always has a period.");
        return { from, to, by, ...amounts(first.allSales, first.allOrders, first.allRefunds),
            periods: rows.map(({ start, sales, orders, refunds }) => ({ start, ...amounts(sales, orders, refunds) })) };
    }
}
