import type { QueryOptions, Transaction, TransactionOptions } from "sequelize";
import { env } from "../../../src/config/env.js";
import { createV2Sequelize } from "../../../src/database/v2/connection.js";
import { createSalesV2Persistence } from "../../../src/database/v2/models.js";

/** For sequential HTTP tests only. Keep seed, plain queries and command savepoints
 * on one connection, without changing other suites or the Sequelize prototype. */
export const isolatedShopDb = async () => {
    const target = env.V2_MIGRATIONS_TARGET_DATABASE;
    if (!target?.endsWith("_test")) throw new Error("Requires an isolated test database.");
    const db = createV2Sequelize(target);
    const outer = await db.transaction();
    const query = db.query.bind(db), transaction = db.transaction.bind(db);
    // Application reads may use Promise.all. pg expects one query at a time per connection.
    let ready = Promise.resolve();
    db.query = ((sql: string, options?: QueryOptions) => {
        const result = ready.then(() => query(sql, { ...options, transaction: options?.transaction ?? outer }));
        ready = result.then(() => undefined, () => undefined);
        return result;
    }) as typeof db.query;
    type Work = (tx: Transaction) => Promise<unknown>;
    db.transaction = ((options: TransactionOptions | Work = {}, work?: Work) => {
        if (typeof options === "function") return transaction({ transaction: outer }, options);
        // Sequelize reuses the parent's name for a child savepoint. Give all sequential
        // savepoints the same parent so rolling back checkout also undoes its stock reservation.
        const nested = { ...options, transaction: outer };
        return work ? transaction(nested, work) : transaction(nested);
    }) as typeof db.transaction;
    return {
        db, persistence: createSalesV2Persistence(db),
        async rollback() {
            try { await outer.rollback(); } finally { await db.close(); }
        },
    };
};
