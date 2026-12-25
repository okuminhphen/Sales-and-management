import type { QueryInterface } from "sequelize";

// Every category names the product form of its goods, so a mixed shop can sell shoes and phones side by side.
// The groups a solution suggests carry that form too. The names stay as they were in migration 0007.
const starterCategories = {
    fashion: [["Quần áo", "fashion"], ["Túi xách", "fashion"], ["Giày dép", "fashion"]],
    electronics: [["Điện thoại", "electronics"], ["Đồng hồ", "electronics"]],
    furniture: [["Sofa", "furniture"], ["Bàn ghế", "furniture"]],
    general: [["Giày dép", "fashion"], ["Quần áo", "fashion"], ["Điện tử", "electronics"], ["Tạp hóa", "general"], ["Nội thất", "furniture"]],
} as const;

export default {
    async up(query: QueryInterface): Promise<void> {
        await query.sequelize.transaction(async (transaction) => {
            const run = (sql: string, replacements: string[] = []) => query.sequelize.query(sql, { transaction, replacements });

            // Until now a category could only hold what its shop sells.
            await run(`ALTER TABLE "categories" ADD COLUMN "catalog_profile_id" BIGINT`);
            await run(`UPDATE "categories" c SET "catalog_profile_id" = s."industry_profile_id"
                FROM "stores" s WHERE s."id" = c."store_id"`);
            await run(`ALTER TABLE "categories" ALTER COLUMN "catalog_profile_id" SET NOT NULL,
                ADD CONSTRAINT "fk_categories_profile" FOREIGN KEY ("catalog_profile_id")
                REFERENCES "industry_profiles" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT`);
            await run(`CREATE INDEX "idx_categories_profile" ON "categories" ("catalog_profile_id")`);

            for (const [code, categories] of Object.entries(starterCategories)) {
                await run(`UPDATE "industry_profiles" SET "manifest" = jsonb_set("manifest", '{categories}', CAST(? AS JSONB))
                    WHERE "code" = ? AND "version" = 1`,
                [JSON.stringify(categories.map(([name, profile]) => ({ name, profile }))), code]);
            }
        });
    },
};
