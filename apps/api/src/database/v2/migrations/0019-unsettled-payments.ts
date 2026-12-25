import type { QueryInterface } from "sequelize";

// VNPay says nothing when a customer closes its page, so a worker asks about payments without a result. next_check_at is when
// it asks next: 17 minutes after the start, because the page of VNPay closes after 15. One transfer pays back one refund of a
// shop, which includes the older rule about one payment.
const statements = [
    `ALTER TABLE "payments" ADD COLUMN "next_check_at" TIMESTAMPTZ(3) NULL`,
    `/* every shop: payments that already wait for a result */ UPDATE "payments" SET "next_check_at" = "created_at" + INTERVAL '17 MINUTE'
        WHERE "provider" = 'vnpay' AND "status" IN ('pending', 'processing')`,
    `CREATE INDEX "idx_payments_next_check" ON "payments" ("next_check_at") WHERE "status" IN ('pending', 'processing')`,
    `ALTER TABLE "refunds" DROP CONSTRAINT "uq_refund_payment_provider_reference",
        ADD CONSTRAINT "uq_refund_store_reference" UNIQUE ("store_id", "provider_refund_id")`,
];

export default {
    async up(query: QueryInterface): Promise<void> {
        for (const statement of statements) await query.sequelize.query(statement);
    },
};
