import { QueryTypes, type QueryInterface } from "sequelize";

// Every module names its own shop now, so a write that forgets it must fail instead of landing in happyshop.
// Dropping a default changes only the column definition: existing rows keep the shop they already have.
export default {
    async up(query: QueryInterface): Promise<void> {
        await query.sequelize.transaction(async (transaction) => {
            const columns = await query.sequelize.query<{ table: string }>(`SELECT table_name AS "table"
                FROM information_schema.columns
                WHERE table_schema = current_schema() AND column_name = 'store_id' AND column_default IS NOT NULL
                ORDER BY table_name`, { transaction, type: QueryTypes.SELECT });
            for (const { table } of columns) {
                await query.sequelize.query(`ALTER TABLE "${table}" ALTER COLUMN "store_id" DROP DEFAULT`, { transaction });
            }
        });
    },
};
