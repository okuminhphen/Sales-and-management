import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Op, type Transaction } from "sequelize";
import { env, type AppEnv } from "../../config/env.js";
import { toCatalogPublicImage } from "../../modules/catalog/application/catalog-public-media.js";
import { readProductWrite } from "../../modules/catalog/application/store-product.contract.js";
import { SequelizeCatalogCategoryCommandV2Repository } from "../../modules/catalog/persistence/catalog-category-command-v2.repository.js";
import { getCatalogModel } from "../../modules/catalog/persistence/catalog.model-types.js";
import type { CategoryAttributes, ProductAttributes, ProductVariantAttributes } from "../../modules/catalog/persistence/catalog.models.js";
import { appendCatalogProductEvent } from "../../modules/catalog/persistence/product-events.js";
import { StoreProductRepository } from "../../modules/catalog/persistence/store-product.repository.js";
import { SequelizeBranchV2Repository } from "../../modules/identity-access/persistence/branch-v2.repository.js";
import { SequelizeInventoryAdjustmentV2Repository } from "../../modules/inventory-transfer/persistence/inventory-adjustment-v2.repository.js";
import { LEGACY_STORE_SLUG } from "../../modules/stores/persistence/legacy-store.js";
import { serializeEntityId, type EntityId } from "../../shared/contracts/database-scalars.js";
import { createV2Sequelize } from "./connection.js";
import { demoGoods } from "./demo-goods.js";
import { createSalesV2Persistence } from "./models.js";
import type { V2Persistence } from "./persistence.js";

type Settings = Pick<AppEnv, "NODE_ENV" | "DATABASE_HOST" | "DATABASE_NAME" | "V2_MIGRATIONS_TARGET_DATABASE" | "FRONTEND_URL">;

const outlets = [
    { code: "DEMO-VUON", name: "Vườn Mẫu", address: "Ô A, khu vườn minh họa (địa chỉ mẫu)", phone: "0000000001 (mẫu)" },
    { code: "DEMO-DOI", name: "Đồi Mẫu", address: "Ô B, đồi minh họa (địa chỉ mẫu)", phone: "0000000002 (mẫu)" },
] as const;

const forms = {
    "Áo": ["apparel", "size"], "Quần": ["apparel", "size"],
    "Túi xách": ["bag", "color"], "Giày": ["shoe", "shoeSize"],
} as const;

// Join repository writes to the current unit of work. A crash cannot leave a product without its opening stock.
const within = (db: V2Persistence, transaction: Transaction): V2Persistence => ({
    ...db, inTransaction: work => work(transaction),
});

const prepare = (db: V2Persistence) => db.inTransaction(async transaction => {
    const shop = await db.models.get("Store").findOne({
        where: { slug: LEGACY_STORE_SLUG }, attributes: ["id", "owner_account_id"], transaction, lock: transaction.LOCK.UPDATE,
    });
    if (!shop?.get("owner_account_id")) throw new Error("HappyShop chưa có chủ. Hãy chạy db:claim-store trước.");
    const actorAccountId = serializeEntityId(shop.get("owner_account_id"));
    const scope = { storeId: serializeEntityId(shop.get("id")) };
    const tx = within(db, transaction);
    const branches = new SequelizeBranchV2Repository(tx);
    const branchIds: EntityId[] = [];
    for (const outlet of outlets) {
        const existing = await db.models.get("Branch").findOne({
            where: { ...scope, code: outlet.code }, attributes: ["id"], transaction,
        });
        if (existing) {
            branchIds.push(serializeEntityId(existing.get("id")));
            continue;
        }
        const result = await branches.createBranch(scope, { ...outlet, pickupEnabled: true, type: "branch", email: null });
        if ("kind" in result) throw new Error(result.kind);
        branchIds.push(result.id);
    }

    const categories = new SequelizeCatalogCategoryCommandV2Repository(tx);
    const groups = new Map<string, string>();
    for (const name of new Set(demoGoods.map(item => item.group))) {
        const existing = await getCatalogModel<CategoryAttributes>(db, "Category").findOne({
            where: { ...scope, name, parentId: null }, attributes: ["id"], transaction, order: [["id", "ASC"]],
        });
        if (existing) {
            groups.set(name, existing.dataValues.id);
            continue;
        }
        const result = await categories.create(scope, { name, parentId: null, description: null });
        if (result.kind !== "created") throw new Error(result.kind);
        groups.set(name, result.id);
    }
    return { scope, actorAccountId, branchIds, groups };
});

export const seedDemo = async (db: V2Persistence, settings: Settings = env) => {
    if (settings.NODE_ENV === "production") throw new Error("Không nạp dữ liệu mẫu trên production.");
    const local = ["localhost", "127.0.0.1", "::1"];
    if (!local.includes(settings.DATABASE_HOST) || !local.includes(db.sequelize.config.host ?? "")) {
        throw new Error("Chỉ nạp dữ liệu mẫu vào PostgreSQL cục bộ (localhost).");
    }
    if (settings.V2_MIGRATIONS_TARGET_DATABASE !== settings.DATABASE_NAME || settings.DATABASE_NAME !== db.sequelize.getDatabaseName()) {
        throw new Error("V2_MIGRATIONS_TARGET_DATABASE phải khớp DATABASE_NAME và database kết nối.");
    }
    const web = new URL(settings.FRONTEND_URL);
    if (!["http:", "https:"].includes(web.protocol) || web.username || web.password) throw new Error("FRONTEND_URL không hợp lệ.");
    const { scope, actorAccountId, branchIds, groups } = await prepare(db);
    const products = getCatalogModel<ProductAttributes>(db, "Product");
    const variants = getCatalogModel<ProductVariantAttributes>(db, "ProductVariant");
    let created = 0;
    for (const good of demoGoods) {
        const { slug, group, name, description, material, price } = good;
        const categoryId = groups.get(group)!;
        const [productKind, axis] = forms[group];
        const choices = good.variants.map(([value, garden, hill, override], index) => ({
            sku: `DEMO-${slug.toUpperCase()}-${index + 1}`, value, stock: [garden, hill], override,
        }));
        const image = toCatalogPublicImage({ url: new URL(`/demo-goods/${slug}.svg`, web).href });
        if (!image) throw new Error("FRONTEND_URL không tạo được địa chỉ ảnh hợp lệ.");
        const added = await db.inTransaction(async transaction => {
            // Serialize two simultaneous runs before either checks whether this product exists.
            await db.models.get("Store").findOne({
                where: { id: scope.storeId, slug: LEGACY_STORE_SLUG, owner_account_id: actorAccountId },
                attributes: ["id"], transaction, lock: transaction.LOCK.UPDATE, rejectOnEmpty: true,
            });
            // A committed opening movement survives edits to the name, slug, SKU, price, status and stock.
            const prefix = `demo:${scope.storeId}:${slug}:`;
            if (await db.models.get("InventoryMovement").findOne({
                where: { ...scope, idempotencyKey: { [Op.like]: prefix + "%" } }, attributes: ["id"], transaction,
            })) return false;
            if (await products.findOne({ where: { ...scope, slug }, attributes: ["id"], transaction })) return false;
            const tx = within(db, transaction);
            const catalog = new StoreProductRepository(tx);
            const input = await readProductWrite({
                name, slug, description, categoryId, productKind, status: "active", attributes: { material }, basePrice: String(price),
                options: [{ axis, values: choices.map(choice => choice.value) }],
                variants: choices.map(({ sku, value, override }) => ({
                    sku, choices: { [axis]: value }, ...(override ? { priceOverride: String(override) } : {}),
                })),
            }, true, id => catalog.profileOf(scope, id));
            const productId = await catalog.save(scope, input);
            // A bundled SVG has no cloud upload reservation or publicId to clean up. Use the same image event as replaceImages.
            const product = await products.findOne({ where: { ...scope, id: productId }, transaction, rejectOnEmpty: true });
            await product.update({ images: [image], updatedAt: new Date() }, { transaction });
            await appendCatalogProductEvent(tx, transaction, product.dataValues, "catalog.product.upserted");

            const saved = await variants.findAll({ where: { ...scope, productId }, attributes: ["sku", "id"], transaction });
            const inventory = new SequelizeInventoryAdjustmentV2Repository(tx);
            for (const { sku, stock } of choices) {
                const variantId = serializeEntityId(saved.find(row => row.dataValues.sku === sku)?.dataValues.id);
                for (const [index, branchId] of branchIds.entries()) {
                    const quantityDelta = stock[index]!;
                    if (!quantityDelta) continue; // No adjustment is needed for an out-of-stock choice.
                    const result = await inventory.adjust(scope, {
                        actorAccountId, branchId, variantId, quantityDelta, reason: "Nhập hàng mẫu",
                        idempotencyKey: `${prefix}${sku}:${branchId}`,
                    });
                    if (result.kind !== "adjusted") throw new Error(`${sku}: ${result.kind}`);
                }
            }
            return true;
        });
        if (added) created++;
    }
    return { created, skipped: demoGoods.length - created };
};

const run = async () => {
    const sequelize = createV2Sequelize();
    try {
        const { created, skipped } = await seedDemo(createSalesV2Persistence(sequelize));
        console.log(`HappyShop: tạo mới ${created} sản phẩm, bỏ qua ${skipped}.`);
    } finally {
        await sequelize.close();
    }
};

if (process.argv[1] && resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1])) {
    run().catch((error: unknown) => {
        console.error(error instanceof Error ? error.message : error);
        process.exitCode = 1;
    });
}
