import { randomUUID } from "node:crypto";
import { QueryTypes, type Transaction } from "sequelize";
import type { V2Persistence } from "../../../database/v2/persistence.js";
import { serializeDatabaseEntityId, type EntityId } from "../../../shared/contracts/database-scalars.js";
import type {
    CatalogCategoryCommandV2Repository, CategoryChangeV2, CategoryCommandOutcome, CategoryWriteV2,
} from "../application/catalog-category-command-v2.service.js";
import type { CategoryAttributes } from "./catalog.models.js";
import { getCatalogModel, type CatalogModel } from "./catalog.model-types.js";
import type { StoreScope } from "../../stores/application/store-scope.js";

type CategoryLink = { id: string; parentId: string | null };

const plainSlug = (name: string): string => name.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d").toLowerCase().replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "").slice(0, 180) || "category";
const slugFor = (name: string): string => `${plainSlug(name)}-${randomUUID().replace(/-/g, "").slice(0, 12)}`;

/**
 * Gives a shop that has no category yet the groups of its solution, inside the transaction that opens it.
 * Categories are read in code order. These codes keep the given order and come before the ones owners add.
 */
export const insertStarterCategories = async (
    persistence: V2Persistence, { storeId }: StoreScope, categories: readonly { name: string; profileId: string }[], transaction: Transaction,
): Promise<void> => {
    const now = new Date();
    await getCatalogModel<CategoryAttributes>(persistence, "Category").bulkCreate(categories.map(({ name, profileId }, index) => ({
        storeId, parentId: null, catalogProfileId: profileId, code: `BASE_${String(index + 1).padStart(2, "0")}`,
        name, slug: plainSlug(name), description: null, createdAt: now, updatedAt: now,
    })), { transaction });
};

/** Locks the hierarchy of one shop in ID order to serialize concurrent reparenting decisions. */
export class SequelizeCatalogCategoryCommandV2Repository implements CatalogCategoryCommandV2Repository {
    private readonly category: CatalogModel<CategoryAttributes>;

    constructor(private readonly persistence: V2Persistence) {
        this.category = getCatalogModel<CategoryAttributes>(persistence, "Category");
    }

    private async lockedHierarchy(
        scope: StoreScope, transaction: Parameters<Parameters<V2Persistence["inTransaction"]>[0]>[0],
    ): Promise<readonly CategoryLink[]> {
        return this.persistence.sequelize.query<CategoryLink>(
            "SELECT id, parent_id AS \"parentId\" FROM categories WHERE store_id = ? ORDER BY id FOR UPDATE",
            { replacements: [scope.storeId], type: QueryTypes.SELECT, transaction },
        );
    }

    async create(scope: StoreScope, input: CategoryWriteV2): Promise<CategoryCommandOutcome> {
        return this.persistence.inTransaction(async (transaction) => {
            if (input.parentId !== null) {
                const hierarchy = await this.lockedHierarchy(scope, transaction);
                if (!hierarchy.some((item) => item.id === input.parentId)) return { kind: "parent_not_found" };
            }
            // A group inside another sells the same kind of goods. Otherwise it follows the solution of the shop.
            const [form] = await this.persistence.sequelize.query<{ id: string }>(
                `SELECT COALESCE((SELECT catalog_profile_id FROM categories WHERE store_id = s.id AND id = ?), s.industry_profile_id) AS id
                 FROM stores s WHERE s.id = ?`,
                { replacements: [input.parentId, scope.storeId], type: QueryTypes.SELECT, transaction },
            );
            const now = new Date();
            const category = await this.category.create({
                storeId: scope.storeId,
                parentId: input.parentId,
                catalogProfileId: form!.id,
                code: `CAT_${randomUUID().replace(/-/g, "").toUpperCase()}`,
                name: input.name,
                slug: slugFor(input.name),
                description: input.description,
                createdAt: now,
                updatedAt: now,
            }, { transaction });
            return { kind: "created", id: serializeDatabaseEntityId(category.dataValues.id) };
        });
    }

    async update(scope: StoreScope, id: EntityId, patch: CategoryChangeV2): Promise<CategoryCommandOutcome> {
        return this.persistence.inTransaction(async (transaction) => {
            const hierarchy = await this.lockedHierarchy(scope, transaction);
            if (!hierarchy.some((item) => item.id === id)) return { kind: "category_not_found" };
            if (patch.parentId !== undefined && patch.parentId !== null) {
                const parents = new Map(hierarchy.map((item) => [item.id, item.parentId]));
                if (!parents.has(patch.parentId)) return { kind: "parent_not_found" };
                const seen = new Set<string>();
                let cursor: string | null = patch.parentId;
                while (cursor !== null) {
                    if (cursor === id || seen.has(cursor)) return { kind: "category_cycle" };
                    seen.add(cursor);
                    cursor = parents.get(cursor) ?? null;
                }
            }
            await this.category.update({ ...patch, updatedAt: new Date() }, { where: { storeId: scope.storeId, id }, transaction });
            return { kind: "updated", id };
        });
    }

    async remove(scope: StoreScope, id: EntityId): Promise<CategoryCommandOutcome> {
        return this.persistence.inTransaction(async (transaction) => {
            const hierarchy = await this.lockedHierarchy(scope, transaction);
            if (!hierarchy.some((item) => item.id === id)) return { kind: "category_not_found" };
            if (hierarchy.some((item) => item.parentId === id)) return { kind: "category_in_use" };
            const products = await this.persistence.sequelize.query<{ id: string }>(
                "SELECT id FROM products WHERE store_id = ? AND category_id = ? LIMIT 1 FOR UPDATE",
                { replacements: [scope.storeId, id], type: QueryTypes.SELECT, transaction },
            );
            if (products.length > 0) return { kind: "category_in_use" };
            await this.category.destroy({ where: { storeId: scope.storeId, id }, transaction });
            return { kind: "deleted" };
        });
    }
}
