import { QueryTypes, type Transaction } from "sequelize";
import type { V2Persistence } from "../../../database/v2/persistence.js";
import type { EntityId } from "../../../shared/contracts/database-scalars.js";
import type { StoreScope } from "../../stores/application/store-scope.js";
import type {
    CartMutationV2Repository,
    RemoveCartItemOutcome,
    SetCartLineOutcome,
} from "../application/cart-mutation-v2.service.js";

type IdRow = { id: string | number };
type QuantityRow = { quantity: number };

/** Serializes writes per customer cart; unique constraints remain the final DB safeguard. */
export class SequelizeCartMutationV2Repository implements CartMutationV2Repository {
    constructor(private readonly persistence: V2Persistence) {}

    async set(scope: StoreScope, customerId: EntityId, variantId: EntityId, quantity: number, from: number): Promise<SetCartLineOutcome> {
        return this.persistence.inTransaction(async (transaction) => {
            const variants = await this.persistence.sequelize.query<IdRow>(
                `SELECT product_variants.id AS id
                 FROM product_variants
                 INNER JOIN products ON products.store_id = product_variants.store_id AND products.id = product_variants.product_id
                 WHERE product_variants.id = ? AND product_variants.store_id = ?
                   AND product_variants.status = 'active' AND products.status = 'active'`,
                { replacements: [variantId, scope.storeId], type: QueryTypes.SELECT, transaction },
            );
            if (!variants[0]) return { kind: "variant_unavailable" };

            await this.persistence.sequelize.query(
                `INSERT INTO carts (store_id, customer_id, created_at, updated_at)
                 VALUES (?, ?, statement_timestamp(), statement_timestamp())
                 ON CONFLICT (customer_id) DO NOTHING`,
                { replacements: [scope.storeId, customerId], transaction },
            );
            const cartId = await this.lockCart(scope, customerId, transaction);
            const items = await this.persistence.sequelize.query<QuantityRow>(
                `SELECT quantity FROM cart_items
                 WHERE store_id = ? AND cart_id = ? AND product_variant_id = ? FOR UPDATE`,
                { replacements: [scope.storeId, cartId, variantId], type: QueryTypes.SELECT, transaction },
            );
            const current = items[0]?.quantity ?? 0;
            // The same command may arrive again after its answer was lost.
            if (current === quantity) return { kind: "set", quantity };
            if (current !== from) return { kind: "cart_changed" };
            await this.persistence.sequelize.query(
                `INSERT INTO cart_items (store_id, cart_id, product_variant_id, quantity, created_at, updated_at)
                 VALUES (?, ?, ?, ?, statement_timestamp(), statement_timestamp())
                 ON CONFLICT (cart_id, product_variant_id) DO UPDATE SET quantity = EXCLUDED.quantity, updated_at = EXCLUDED.updated_at`,
                { replacements: [scope.storeId, cartId, variantId, quantity], transaction },
            );
            return { kind: "set", quantity };
        });
    }

    async remove(scope: StoreScope, customerId: EntityId, cartItemId: EntityId): Promise<RemoveCartItemOutcome> {
        return this.persistence.inTransaction(async (transaction) => {
            const carts = await this.persistence.sequelize.query<IdRow>(
                "SELECT id FROM carts WHERE customer_id = ? AND store_id = ? FOR UPDATE",
                { replacements: [customerId, scope.storeId], type: QueryTypes.SELECT, transaction },
            );
            const cartId = carts[0]?.id;
            if (!cartId) return { kind: "item_not_found" };
            const affectedRows = await this.persistence.sequelize.query(
                "DELETE FROM cart_items WHERE store_id = ? AND id = ? AND cart_id = ?",
                { replacements: [scope.storeId, cartItemId, cartId], type: QueryTypes.BULKDELETE, transaction },
            );
            if (affectedRows === 0) return { kind: "item_not_found" };
            if (affectedRows !== 1) throw new TypeError("Cart item deletion affected an unexpected number of rows.");
            return { kind: "removed" };
        });
    }

    private async lockCart(scope: StoreScope, customerId: EntityId, transaction: Transaction): Promise<string | number> {
        const rows = await this.persistence.sequelize.query<IdRow>(
            "SELECT id FROM carts WHERE customer_id = ? AND store_id = ? FOR UPDATE",
            { replacements: [customerId, scope.storeId], type: QueryTypes.SELECT, transaction },
        );
        if (!rows[0]) throw new Error("Cart was not created.");
        return rows[0].id;
    }
}
