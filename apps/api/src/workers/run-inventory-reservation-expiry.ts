import { createV2Sequelize } from "../database/v2/connection.js";
import { parseWorkerEnv } from "../config/worker-env.js";
import { createSalesV2Persistence } from "../database/v2/models.js";
import { InventoryReservationExpiryV2Worker } from "../modules/inventory-transfer/application/inventory-reservation-expiry-v2.worker.js";
import { SequelizeOrderExpiryRepository } from "../modules/commerce/persistence/order-expiry.repository.js";
import { logger } from "../observability/logger.js";

const workerEnv = parseWorkerEnv(process.env, "expiry");
const sequelize = createV2Sequelize(workerEnv.DATABASE_NAME, workerEnv);
const wait = (milliseconds: number): Promise<void> =>
    new Promise((resolve) => setTimeout(resolve, milliseconds));
let stopping = false;
process.once("SIGINT", () => { stopping = true; });
process.once("SIGTERM", () => { stopping = true; });

const run = async (): Promise<void> => {
    await sequelize.authenticate();
    logger.info("inventory_reservation.expiry_worker_started");
    const worker = new InventoryReservationExpiryV2Worker({
        repository: new SequelizeOrderExpiryRepository(createSalesV2Persistence(sequelize)),
    });
    while (!stopping) {
        try {
            const { expired, skipped, exhausted } = await worker.runBatch();
            if (expired) logger.info("inventory_reservation.hold_expired", { expired, skipped });
            // Idle after a complete scan. Yield briefly between bounded batches of protected holds.
            if (exhausted) await wait(1_000);
            else if (!expired) await wait(25);
        } catch (error) {
            logger.error("inventory_reservation.expiry_worker_failed", {
                errorName: error instanceof Error ? error.name : "UnknownError",
            });
            await wait(5_000);
        }
    }
};

run().catch((error) => {
    logger.error("inventory_reservation.expiry_worker_stopped", {
        errorName: error instanceof Error ? error.name : "UnknownError",
    });
    process.exitCode = 1;
}).finally(async () => sequelize.close());
