import { QueryTypes } from "sequelize";
import type { V2Persistence } from "../../../database/v2/persistence.js";
import { serializeDatabaseEntityId, serializeMoney } from "../../../shared/contracts/database-scalars.js";
import type { UnsettledPayment, UnsettledPaymentRepository } from "../application/payment-reconciler.js";

export class SequelizeUnsettledPaymentRepository implements UnsettledPaymentRepository {
    constructor(private readonly persistence: V2Persistence) {}

    /** The older a payment, the longer until the next question: from two minutes up to a day. */
    async claimNext(): Promise<UnsettledPayment | null> {
        const [row] = await this.persistence.sequelize.query<{ id: unknown; storeId: string; amount: string; createdAt: Date; configId: unknown }>(
            `/* every shop: one worker asks for all of them */
             UPDATE payments SET next_check_at = statement_timestamp()
                 + LEAST(GREATEST((statement_timestamp() - created_at) / 4, INTERVAL '2 MINUTE'), INTERVAL '1 DAY')
             WHERE (store_id, id) = (SELECT store_id, id FROM payments WHERE status IN ('pending', 'processing') AND next_check_at <= statement_timestamp()
                 ORDER BY next_check_at LIMIT 1 FOR UPDATE SKIP LOCKED)
             RETURNING id, store_id AS "storeId", amount, created_at AS "createdAt", payment_config_id AS "configId"`, { type: QueryTypes.SELECT });
        return row ? { storeId: row.storeId, id: serializeDatabaseEntityId(row.id), amount: serializeMoney(row.amount), createdAt: new Date(row.createdAt),
            configId: row.configId === null ? null : serializeDatabaseEntityId(row.configId) } : null;
    }
}
