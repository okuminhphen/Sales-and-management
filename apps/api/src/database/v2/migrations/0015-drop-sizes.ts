import { QueryTypes, type QueryInterface } from "sequelize";

// Migration 0013 copied the size of every SKU into the choices of its product. Nothing reads the old column any more.
export default {
    async up(query: QueryInterface): Promise<void> {
        await query.sequelize.transaction(async (transaction) => {
            const run = (sql: string) => query.sequelize.query(sql, { transaction });
            await run(`LOCK TABLE "product_variants" IN ACCESS EXCLUSIVE MODE`);
            const lost = await query.sequelize.query<{ storeId: string; id: string }>(
                `SELECT v."store_id" AS "storeId", v."id" FROM "product_variants" v
                 WHERE v."size_id" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "variant_values" x JOIN "product_options" o
                    ON o."store_id" = x."store_id" AND o."id" = x."option_id" AND o."code" = 'size'
                    WHERE x."store_id" = v."store_id" AND x."product_id" = v."product_id" AND x."variant_id" = v."id")
                 ORDER BY v."id" LIMIT 5`, { transaction, type: QueryTypes.SELECT });
            if (lost.length > 0) {
                throw new Error(`These SKUs have a size but no choice named "size", so dropping it would lose data: ${
                    lost.map(({ storeId, id }) => `shop ${storeId} SKU ${id}`).join(", ")}`);
            }
            await run(`ALTER TABLE "product_variants" DROP COLUMN "size_id"`);
            await run(`DROP TABLE "sizes"`);
            // The unique key on (conversation_id, trigger_message_id) already finds the runs of a conversation.
            await run(`DROP INDEX "idx_assistant_runs_conversation"`);
        });
    },
};
