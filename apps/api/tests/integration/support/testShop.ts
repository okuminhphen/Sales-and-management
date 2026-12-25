import { randomUUID } from "node:crypto";
import { QueryTypes } from "sequelize";
import type { V2Persistence } from "../../../src/database/v2/persistence.js";
import { CatalogCategoryCommandV2Service } from "../../../src/modules/catalog/application/catalog-category-command-v2.service.js";
import { CatalogProductCommandV2Service } from "../../../src/modules/catalog/application/catalog-product-command-v2.service.js";
import type { Solution } from "../../../src/modules/catalog/application/product-profiles.js";
import { CatalogVariantCommandV2Service } from "../../../src/modules/catalog/application/catalog-variant-command-v2.service.js";
import { SequelizeCatalogCategoryCommandV2Repository } from "../../../src/modules/catalog/persistence/catalog-category-command-v2.repository.js";
import { SequelizeCatalogProductCommandV2Repository } from "../../../src/modules/catalog/persistence/catalog-product-command-v2.repository.js";
import { SequelizeCatalogVariantCommandV2Repository } from "../../../src/modules/catalog/persistence/catalog-variant-command-v2.repository.js";
import type { V2AccessContext } from "../../../src/modules/identity-access/application/access-context.js";
import { BranchV2Service } from "../../../src/modules/identity-access/application/branch-v2.service.js";
import { SequelizeBranchV2Repository } from "../../../src/modules/identity-access/persistence/branch-v2.repository.js";
import { SequelizeV2AccessContextRepository } from "../../../src/modules/identity-access/persistence/v2-access-context.repository.js";
import { InventoryAdjustmentV2Service } from "../../../src/modules/inventory-transfer/application/inventory-adjustment-v2.service.js";
import { SequelizeInventoryAdjustmentV2Repository } from "../../../src/modules/inventory-transfer/persistence/inventory-adjustment-v2.repository.js";
import { StudioRepository } from "../../../src/modules/stores/persistence/studio.repository.js";

/** Opens a new shop through the real studio command and returns its owner's access context. */
export const openTestShop = async (persistence: V2Persistence, industryCode: Solution = "furniture"): Promise<V2AccessContext> => {
    const [account] = await persistence.sequelize.query<{ id: string }>(
        `INSERT INTO accounts (email, status, email_verified_at, created_at, updated_at)
         VALUES (?, 'active', statement_timestamp(), statement_timestamp(), statement_timestamp()) RETURNING id`,
        { replacements: [`${randomUUID()}@example.test`], type: QueryTypes.SELECT });
    const { storeId } = await new StudioRepository(persistence).create(account!.id, randomUUID(),
        { name: "Nếp", slug: `shop-${randomUUID().slice(0, 13)}`, industryCode });
    const owner = await new SequelizeV2AccessContextRepository(persistence).findActiveByAccountId(account!.id, storeId);
    if (!owner) throw new Error("The test shop has no usable owner.");
    return owner;
};

/** Reads one field of a command result, or fails the fixture with the whole result. */
export const need = <T extends object, K extends string>(result: T, key: K): string => {
    if (!(key in result)) throw new Error(`Fixture failed: ${JSON.stringify(result)}`);
    return String(result[key as unknown as keyof T]);
};

export type StockedShop = { outlet: string; product: string; variant: string };

/** Gives a shop one outlet and 100 units of one product. The codes repeat in every shop that shares a suffix. */
export const stockTestShop = async (persistence: V2Persistence, owner: V2AccessContext,
    input: { size: string; price: string; suffix: string }): Promise<StockedShop> => {
    const { size, price, suffix } = input;
    const created = await new BranchV2Service({ repository: new SequelizeBranchV2Repository(persistence) })
        .create(owner, { code: `QUAY-${suffix}`, name: "Quầy", address: "1 Lê Lợi", type: "branch" });
    const outlet = need((created as { branch?: object }).branch ?? created, "id");
    const categoryId = need(await new CatalogCategoryCommandV2Service({
        repository: new SequelizeCatalogCategoryCommandV2Repository(persistence) }).create(owner, { name: "Ghế" }), "id");
    const product = need(await new CatalogProductCommandV2Service({
        repository: new SequelizeCatalogProductCommandV2Repository(persistence) })
        .create(owner, { name: "Ghế", price, categoryId, status: "active" }), "id");
    const variant = need(await new CatalogVariantCommandV2Service({
        repository: new SequelizeCatalogVariantCommandV2Repository(persistence) })
        .create(owner, product, { sizeId: size, sku: `GHE-${suffix}` }), "id");
    const opened = await new InventoryAdjustmentV2Service({ repository: new SequelizeInventoryAdjustmentV2Repository(persistence) })
        .adjust(owner, { branchId: outlet, variantId: variant, quantityDelta: 100, reason: "opening", idempotencyKey: `opening-${suffix}` });
    if (opened.kind !== "adjusted") throw new Error(`Fixture failed: ${JSON.stringify(opened)}`);
    return { outlet, product, variant };
};

/** An account that may buy. It still needs a customer profile in each shop. */
export const openTestBuyer = async (persistence: V2Persistence, passwordHash = "unused"): Promise<string> => {
    const [account] = await persistence.sequelize.query<{ id: string }>(
        `INSERT INTO accounts (email, password_hash, status, email_verified_at, created_at, updated_at)
         VALUES (?, ?, 'active', statement_timestamp(), statement_timestamp(), statement_timestamp()) RETURNING id`,
        { replacements: [`${randomUUID()}@example.test`, passwordHash], type: QueryTypes.SELECT });
    await persistence.sequelize.query(
        `INSERT INTO account_roles (account_id, role_id, scope_type, scope_key, assigned_at)
         SELECT ?, id, 'global', 'GLOBAL', statement_timestamp() FROM roles WHERE code = 'CUSTOMER'`, { replacements: [account!.id] });
    return account!.id;
};

export const testPhone = (): string => `09${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;

/** Adds the customer profile of an account in one shop and returns the access context for buying there. */
export const joinTestShop = async (persistence: V2Persistence, accountId: string, storeId: string,
    phone = testPhone()): Promise<V2AccessContext> => {
    await persistence.sequelize.query(
        `INSERT INTO customers (store_id, account_id, full_name, phone, status, loyalty_points, created_at, updated_at)
         VALUES (?, ?, 'Lan', ?, 'active', 0, statement_timestamp(), statement_timestamp())`,
        { replacements: [storeId, accountId, phone] });
    const buyer = await new SequelizeV2AccessContextRepository(persistence).findActiveByAccountId(accountId, storeId);
    if (!buyer) throw new Error("The test buyer cannot use the shop.");
    return buyer;
};

/** Hires an account into one branch with a seeded role, without the calls an owner makes. */
export const hireTestStaff = async (persistence: V2Persistence, accountId: string,
    input: { storeId: string; branchId: string; roleCode: string }): Promise<void> => {
    const { storeId, branchId, roleCode } = input;
    await persistence.sequelize.query(
        `INSERT INTO employees (store_id, account_id, branch_id, code, full_name, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'An', statement_timestamp(), statement_timestamp())`,
        { replacements: [storeId, accountId, branchId, randomUUID().slice(0, 13).toUpperCase()] });
    await persistence.sequelize.query(
        `INSERT INTO account_roles (account_id, role_id, scope_type, scope_key, store_id, branch_id, assigned_at)
         SELECT ?, id, 'branch', ?, ?, ?, statement_timestamp() FROM roles WHERE code = ?`,
        { replacements: [accountId, `BRANCH:${branchId}`, storeId, branchId, roleCode] });
};

/** Opens the public address of a shop and returns its slug. Nothing publishes a shop yet, so this stands in for it. */
export const publishTestShop = async (persistence: V2Persistence, storeId: string): Promise<string> => {
    await persistence.sequelize.query("UPDATE storefronts SET live_revision_id = draft_revision_id WHERE store_id = ?",
        { replacements: [storeId] });
    const [shop] = await persistence.sequelize.query<{ slug: string }>("SELECT slug FROM stores WHERE id = ?",
        { replacements: [storeId], type: QueryTypes.SELECT });
    return shop!.slug;
};
