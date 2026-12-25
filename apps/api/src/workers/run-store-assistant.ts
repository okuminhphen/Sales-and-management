import { parseWorkerEnv } from "../config/worker-env.js";
import { createV2Sequelize } from "../database/v2/connection.js";
import { createSalesV2Persistence } from "../database/v2/models.js";
import { StoreAssistantWorker } from "../modules/store-builder/application/store-assistant.worker.js";
import { HttpStoreDesigner } from "../modules/store-builder/infrastructure/http-store-designer.js";
import { DesignRepository } from "../modules/store-builder/persistence/design.repository.js";
import { StudioRepository } from "../modules/stores/persistence/studio.repository.js";
import { logger } from "../observability/logger.js";

const workerEnv = parseWorkerEnv(process.env, "assistant");
const sequelize = createV2Sequelize(workerEnv.DATABASE_NAME, workerEnv);
const wait = (milliseconds: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, milliseconds); });
const sweepEvery = 30_000;
let stopping = false;
process.once("SIGINT", () => { stopping = true; });
process.once("SIGTERM", () => { stopping = true; });

const run = async (): Promise<void> => {
    await sequelize.authenticate();
    logger.info("store_assistant.worker_started");
    const persistence = createSalesV2Persistence(sequelize);
    const worker = new StoreAssistantWorker({
        runs: new DesignRepository(persistence, new StudioRepository(persistence)),
        designer: new HttpStoreDesigner({ url: workerEnv.AI_SERVICE_URL, token: workerEnv.AI_INTERNAL_TOKEN }),
    });
    let swept = 0;
    while (!stopping) {
        try {
            if (Date.now() - swept >= sweepEvery) {
                await worker.sweep();
                swept = Date.now();
            }
            if (!await worker.runOnce()) await wait(1_000);
        } catch (error) {
            logger.error("store_assistant.worker_failed", { errorName: error instanceof Error ? error.name : "UnknownError" });
            await wait(5_000);
        }
    }
};

run().catch((error) => {
    logger.error("store_assistant.worker_stopped", { errorName: error instanceof Error ? error.name : "UnknownError" });
    process.exitCode = 1;
}).finally(async () => sequelize.close());
