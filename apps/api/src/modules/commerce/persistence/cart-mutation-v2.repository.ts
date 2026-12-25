import { QueryTypes, type Transaction } from "sequelize";
import type { V2Persistence } from "../../../database/v2/persistence.js";
import type { EntityId } from "../../../shared/contracts/database-scalars.js";
import type { StoreScope } from "../../stores/application/store-scope.js";
import type {
    AddCartItemOutcome,
    CartMutationV2Repository,
    RemoveCartItemOutcome,
    UpdateCartItemOutcome,
} from "../application/cart-mutation-v2.service.js";

const MAX_CART_ITEM_QUANTITY = 2_147_483_647;

type IdRow = { id: string | number };
type QuantityRow = { quantity: number };
type MutableItemRow = { variantStatus: string; productStatus: string };

/** Serializes writes per customer cart; unique constraints remain the final DB safeguard. */
export class SequelizeCartMutationV2Repository implements CartMutationV2Repository {
    constructor(private readonly persistence: V2Persistence) {}

    async add(scope: StoreScope, customerId: EntityId, productVariantId: EntityId, quantity: number): Promise<AddCartItemOutcome> {
        return this.persistence.inTransaction(async (transaction) => {
            const variants = await this.persistence.sequelize.query<IdRow>(
                `SELECT product_variants.id AS id
                 FROM product_variants
                 INNER JOIN products ON products.store_id = product_variants.store_id AND products.id = product_variants.product_id
                 WHERE product_variants.id = ? AND product_variants.store_id = ?
                   AND product_variants.status = 'active' AND products.status = 'active'`,
                { replacements: [productVariantId, scope.storeId], type: QueryTypes.SELECT, transaction },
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
                { replacements: [scope.storeId, cartId, productVariantId], type: QueryTypes.SELECT, transaction },
            );
            const previous = items[0]?.quantity ?? 0;
            if (!Number.isSafeInteger(previous) || previous < 0) {
                throw new TypeError("Database cart item quantity is invalid.");
            }
            const next = previous + quantity;
            if (next > MAX_CART_ITEM_QUANTITY) return { kind: "quantity_limit_exceeded" };

            if (items[0]) {
                await this.persistence.sequelize.query(
                    `UPDATE cart_items SET quantity = ?, updated_at = statement_timestamp()
                     WHERE store_id = ? AND cart_id = ? AND product_variant_id = ?`,
                    { replacements: [next, scope.storeId, cartId, productVariantId], transaction },
                );
            } else {
                await this.persistence.sequelize.query(
                    `INSERT INTO cart_items (store_id, cart_id, product_variant_id, quantity, created_at, updated_at)
                     VALUES (?, ?, ?, ?, statement_timestamp(), statement_timestamp())`,
                    { replacements: [scope.storeId, cartId, productVariantId, next], transaction },
                );
            }
            return { kind: "added", quantity: next };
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

    async update(scope: StoreScope, customerId: EntityId, cartItemId: EntityId, quantity: number): Promise<UpdateCartItemOutcome> {
        return this.persistence.inTransaction(async (transaction) => {
            const carts = await this.persistence.sequelize.query<IdRow>(
                "SELECT id FROM carts WHERE customer_id = ? AND store_id = ? FOR UPDATE",
                { replacements: [customerId, scope.storeId], type: QueryTypes.SELECT, transaction },
            );
            const cartId = carts[0]?.id;
            if (!cartId) return { kind: "item_not_found" };

            const items = await this.persistence.sequelize.query<MutableItemRow>(
                `SELECT product_variants.status AS "variantStatus", products.status AS "productStatus"
                 FROM cart_items
                 INNER JOIN product_variants ON product_variants.store_id = cart_items.store_id AND product_variants.id = cart_items.product_variant_id
                 INNER JOIN products ON products.store_id = cart_items.store_id AND products.id = product_variants.product_id
                 WHERE cart_items.store_id = ? AND cart_items.id = ? AND cart_items.cart_id = ? FOR UPDATE`,
                { replacements: [scope.storeId, cartItemId, cartId], type: QueryTypes.SELECT, transaction },
            );
            if (!items[0]) return { kind: "item_not_found" };
            if (items[0].variantStatus !== "active" || items[0].productStatus !== "active") {
                return { kind: "variant_unavailable" };
            }

            await this.persistence.sequelize.query(
                "UPDATE cart_items SET quantity = ?, updated_at = statement_timestamp() WHERE store_id = ? AND id = ? AND cart_id = ?",
                { replacements: [quantity, scope.storeId, cartItemId, cartId], transaction },
            );
            return { kind: "updated", quantity };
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
