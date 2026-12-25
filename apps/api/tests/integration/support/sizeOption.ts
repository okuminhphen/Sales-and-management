import { QueryTypes, type Sequelize } from "sequelize";

/** Gives raw SKUs of one product their size, the way the old product form does: { [variantId]: size name }. */
export const giveSizes = async (db: Sequelize, storeId: string, productId: string, sizes: Readonly<Record<string, string>>) => {
    const one = async (sql: string, replacements: unknown[]) =>
        (await db.query<{ id: string }>(sql, { replacements, type: QueryTypes.SELECT }))[0]!.id;
    const option = await one(`INSERT INTO product_options (store_id, product_id, code, label, sort_order)
        VALUES (?, ?, 'size', 'Cỡ', 0) RETURNING id`, [storeId, productId]);
    for (const [index, [variantId, name]] of Object.entries(sizes).entries()) {
        const value = await one(`INSERT INTO product_option_values (store_id, product_id, option_id, code, label, sort_order)
            VALUES (?, ?, ?, ?, ?, ?) RETURNING id`, [storeId, productId, option, name.toLowerCase(), name, index]);
        await db.query("INSERT INTO variant_values (store_id, product_id, variant_id, option_id, value_id) VALUES (?, ?, ?, ?, ?)",
            { replacements: [storeId, productId, variantId, option, value] });
        await db.query(`UPDATE product_variants SET option_key = ?, size_id = (SELECT id FROM sizes WHERE lower(name) = lower(?))
            WHERE store_id = ? AND id = ?`, { replacements: [`${option}=${value}`, name, storeId, variantId] });
    }
};
