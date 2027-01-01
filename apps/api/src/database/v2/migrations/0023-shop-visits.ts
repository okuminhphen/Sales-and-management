import type { QueryInterface } from "sequelize";

// No event history or visitor identifiers. One counter per local day and step.
export default {
    async up(query: QueryInterface): Promise<void> {
        await query.sequelize.query(`CREATE TABLE shop_visits (
            store_id BIGINT NOT NULL REFERENCES stores(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
            day DATE NOT NULL,
            step VARCHAR(8) NOT NULL CONSTRAINT chk_shop_visits_step CHECK (step IN ('visit', 'product', 'checkout')),
            hits BIGINT NOT NULL CONSTRAINT chk_shop_visits_hits CHECK (hits > 0),
            PRIMARY KEY (store_id, day, step)
        )`);
    },
};
