import type { Sequelize, Transaction } from "sequelize";
import { reportDependencyFailure } from "../../../observability/dependency-failure.js";

/** FK cascades remove only runs and candidates. Applied revisions belong to the shop. */
export async function purgeExpiredSessions(db: Sequelize, transaction?: Transaction): Promise<void> {
    await db.query(`/* every shop: enforce the session lifetime independently of AI availability */
        DELETE FROM design_sessions WHERE expires_at <= statement_timestamp()`, { transaction });
}

/** Run at startup and once a minute. Never overlap a slow sweep or delay serving the shop. */
export function scheduleSessionRetention(db: Sequelize) {
    let stopping = false;
    let timer: NodeJS.Timeout | undefined;
    const sweep = async (): Promise<void> => {
        try {
            await purgeExpiredSessions(db);
        } catch (error) {
            reportDependencyFailure("store_assistant.retention", error);
        }
        if (!stopping) {
            timer = setTimeout(() => { current = sweep(); }, 60_000).unref();
        }
    };
    let current = sweep();
    return async () => {
        stopping = true;
        clearTimeout(timer);
        await current;
    };
}
