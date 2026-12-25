import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { logger } from "../../observability/logger.js";
import { createV2Sequelize } from "./connection.js";
import { readOpenExceptions, type OpenException } from "./reconcile.js";

/**
 * Tells the person on duty about cases nobody should have to look for. It runs on a schedule of its own,
 * because a worker that died cannot report that it did. Exit 0: fine, 1: somebody has to act, 2: it could not look.
 */
export const checkOperations = async (read: () => Promise<OpenException[]>, log: Pick<typeof logger, "info" | "error"> = logger): Promise<0 | 1 | 2> => {
    try {
        const cases = await read();
        const open = (alert: boolean) => Object.fromEntries(cases.filter((one) => one.alert === alert && one.count !== "0")
            .map(({ code, count }) => [code, Number(count)]));
        const urgent = open(true);
        if (Object.keys(urgent).length === 0) { log.info("operations.checked", open(false)); return 0; }
        log.error("operations.attention_needed", urgent);
        return 1;
    } catch (error) {
        log.error("operations.check_failed", { errorName: error instanceof Error ? error.name : "UnknownError" });
        return 2;
    }
};

if (process.argv[1] && resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1])) {
    const db = createV2Sequelize();
    process.exitCode = await checkOperations(() => readOpenExceptions(db));
    await db.close();
}
