import { QueryTypes } from "sequelize";
import type { V2Persistence } from "../../../database/v2/persistence.js";
import type { EntityId } from "../../../shared/contracts/database-scalars.js";
import type { StoreScope } from "../../stores/application/store-scope.js";
import type { PaymentStateRows, PaymentStatusRepository } from "../application/payment-status-v2.service.js";

export class SequelizePaymentStatusV2Repository implements PaymentStatusRepository {
    constructor(private readonly persistence: V2Persistence) {}
    /** For the browser return, which names no shop. Call it only with a payment id from a verified signature. */
    async orderForVnPayPayment(paymentId: EntityId): Promise<{ orderId: string; storeSlug: string } | null> {
        const rows = await this.persistence.sequelize.query<{ orderId: string; storeSlug: string }>(
            `/* every shop: the signed reference names only the payment */ SELECT CAST(p.order_id AS TEXT) AS "orderId", s.slug AS "storeSlug" FROM payments p JOIN stores s ON s.id = p.store_id
             WHERE p.id = ? AND p.provider = 'vnpay'`,
            { replacements: [paymentId], type: QueryTypes.SELECT },
        );
        return rows[0] ?? null;
    }
    async read(scope: StoreScope, orderId: EntityId): Promise<PaymentStateRows> {
        // One statement: payment and refund facts must come from the same DB snapshot.
        const rows = await this.persistence.sequelize.query<{ kind: string; status: string; amount: string;
            provider: string; merchantReference: string; createdAt: Date | string | null; definitiveFailure: number }>(
            `SELECT 'payment' AS kind, status, amount, provider,
                    merchant_reference AS "merchantReference", created_at AS "createdAt",
                    EXISTS (SELECT 1 FROM payment_events e WHERE e.store_id = payments.store_id AND e.payment_id = payments.id
                        AND e.provider = 'vnpay' AND e.event_type = 'vnpay.payment.failed.definitive'
                        AND e.verified_at IS NOT NULL AND e.processed_at IS NOT NULL) AS "definitiveFailure"
             FROM payments WHERE order_id = ? AND store_id = ?
             UNION ALL
             SELECT 'refund' AS kind, r.status, r.amount, NULL, NULL, NULL, NULL FROM refunds r
             JOIN payments p ON p.store_id = r.store_id AND p.id = r.payment_id WHERE p.order_id = ? AND p.store_id = ?`,
            { replacements: [orderId, scope.storeId, orderId, scope.storeId], type: QueryTypes.SELECT },
        );
        return { payments: rows.filter(row => row.kind === "payment"), refunds: rows.filter(row => row.kind === "refund") };
    }
}
