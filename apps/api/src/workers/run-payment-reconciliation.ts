import { createV2Sequelize } from "../database/v2/connection.js";
import { parseWorkerEnv } from "../config/worker-env.js";
import { createSalesV2Persistence } from "../database/v2/models.js";
import { VnPayQueryClient } from "../infrastructure/payment/vnpay-query.js";
import { askWithItsMerchant, PaymentReconciler } from "../modules/payment/application/payment-reconciler.js";
import { SequelizePaymentConfigRepository } from "../modules/payment/persistence/payment-config.repository.js";
import { SequelizeUnsettledPaymentRepository } from "../modules/payment/persistence/unsettled-payment.repository.js";
import { SequelizeVnPayPaymentCallbackV2Repository } from "../modules/payment/persistence/vnpay-payment-callback-v2.repository.js";
import { logger } from "../observability/logger.js";
import { SecretBox } from "../security/secret-box.js";

const env = parseWorkerEnv(process.env, "reconcile");
const sequelize = createV2Sequelize(env.DATABASE_NAME, env);
const wait = (milliseconds: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, milliseconds));
const report = (event: string, error: unknown) => logger.error(event, { errorName: error instanceof Error ? error.name : "UnknownError" });
let stopping = false;
process.once("SIGINT", () => { stopping = true; });
process.once("SIGTERM", () => { stopping = true; });

const run = async (): Promise<void> => {
    await sequelize.authenticate();
    logger.info("payment.reconciliation_worker_started");
    const persistence = createSalesV2Persistence(sequelize);
    const reconciler = new PaymentReconciler({
        payments: new SequelizeUnsettledPaymentRepository(persistence),
        callbacks: new SequelizeVnPayPaymentCallbackV2Repository(persistence),
        ask: askWithItsMerchant({
            merchants: new SequelizePaymentConfigRepository(persistence, SecretBox.fromKeys(env.PAYMENT_CONFIG_KEY)),
            platform: env.VNP_TMN_CODE && env.VNP_HASH_SECRET ? { tmnCode: env.VNP_TMN_CODE, hashSecret: env.VNP_HASH_SECRET } : null,
            vnpay: new VnPayQueryClient({ url: env.VNP_API_URL }),
        }),
    });
    while (!stopping) {
        try {
            if (await reconciler.runOnce()) logger.info("payment.reconciliation_asked");
            else await wait(5_000);
        } catch (error) {
            report("payment.reconciliation_worker_failed", error);
            await wait(5_000);
        }
    }
};

run().catch((error) => {
    report("payment.reconciliation_worker_stopped", error);
    process.exitCode = 1;
}).finally(async () => sequelize.close());
