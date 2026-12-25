import { randomUUID } from "node:crypto";
import { ForeignKeyConstraintError, QueryTypes, UniqueConstraintError, type Transaction } from "sequelize";
import type { V2Persistence } from "../../../database/v2/persistence.js";
import { retryV2Transaction } from "../../../database/v2/transaction-retry.js";
import { violatedUniqueConstraint } from "../../../database/v2/unique-violation.js";
import { serializeMoney } from "../../../shared/contracts/database-scalars.js";
import { RequestProblem } from "../../../shared/http/data-endpoint.js";
import { plainSql, wordPatterns } from "../../../shared/persistence/plain-search.js";
import type { StoreScope } from "../../stores/application/store-scope.js";
import { toCatalogPublicImages } from "../application/catalog-public-media.js";
import { kindByCode, type ProductProfile } from "../application/product-profiles.js";
import type { ProductChoice, ProductSpec } from "../application/product-spec.js";
import type { OfficeListQuery, ProductWrite } from "../application/store-product.contract.js";
import { optionValue } from "../application/variant-choices.js";
import { appendCatalogProductEvent, nextProductVersion } from "./catalog-product-command-v2.repository.js";
import { getCatalogModel } from "./catalog.model-types.js";
import type { ProductAttributes } from "./catalog.models.js";

const notFound = () => new RequestProblem(404, "PRODUCT_NOT_FOUND");
const slugFor = (name: string): string => name.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 180).replace(/-$/, "") || "san-pham";

/** A SKU that stock, a cart, an order or a transfer points to. It can be taken off sale, but never deleted or given another meaning. */
const isUsed = (variant: string) => `(${["inventories", "inventory_movements", "cart_items", "order_items", "stock_request_items", "transfer_receipt_items"]
    .map((table) => `EXISTS (SELECT 1 FROM ${table} u WHERE u.store_id = ${variant}.store_id AND u.product_variant_id = ${variant}.id)`).join(" OR ")})`;
/** The choices of a SKU by code: {"size":"m","color":"đen"}. */
const choiceCodes = (variant: string) => `COALESCE((SELECT jsonb_object_agg(o.code, x.code) FROM variant_values picked
    JOIN product_options o ON o.store_id = picked.store_id AND o.id = picked.option_id
    JOIN product_option_values x ON x.store_id = picked.store_id AND x.id = picked.value_id
    WHERE picked.store_id = ${variant}.store_id AND picked.product_id = ${variant}.product_id AND picked.variant_id = ${variant}.id), '{}')`;

type Codes = Record<string, string>;
type VariantRow = { id: string; sku: string; status: string; priceOverride: string | null; choices: Codes; used: boolean };
type OptionRow = { id: string; code: string; label: string };
type ValueRow = { id: string; optionId: string; code: string; label: string; numericValue: string | null };
type StockRow = { variantId: string; branchId: string; onHand: number; reserved: number };

const combination = (choices: Codes): string => JSON.stringify(Object.entries(choices).sort(([a], [b]) => a < b ? -1 : 1));

/** Products as the people who run a shop edit them: one whole document, saved in one transaction. */
export class StoreProductRepository {
    constructor(private readonly persistence: V2Persistence) {}

    private rows<T extends object>(sql: string, replacements: unknown[], transaction?: Transaction): Promise<T[]> {
        return this.persistence.sequelize.query<T>(sql, { replacements, type: QueryTypes.SELECT, transaction });
    }

    async profileOf(scope: StoreScope, categoryId: string): Promise<ProductProfile> {
        const [category] = await this.rows<{ code: ProductProfile }>(`SELECT p.code FROM categories c
            JOIN industry_profiles p ON p.id = c.catalog_profile_id WHERE c.store_id = ? AND c.id = ?`, [scope.storeId, categoryId]);
        if (!category) throw new RequestProblem(404, "CATEGORY_NOT_FOUND");
        return category.code;
    }

    async list(scope: StoreScope, { page, limit, status, categoryId, q }: OfficeListQuery) {
        const conditions = ["p.store_id = ?"], values: unknown[] = [scope.storeId];
        if (status) { conditions.push("p.status = ?"); values.push(status); }
        if (categoryId) { conditions.push("p.category_id = ?"); values.push(categoryId); }
        const words = wordPatterns(q ?? "");
        if (q && words.length > 0) {
            conditions.push(`(${words.map(() => `${plainSql("p.name")} LIKE ?`).join(" AND ")} OR EXISTS (SELECT 1 FROM product_variants v
                WHERE v.store_id = p.store_id AND v.product_id = p.id AND v.sku ILIKE ?))`);
            values.push(...words, `%${q.replace(/[\\%_]/g, "\\$&")}%`);
        }
        const where = conditions.join(" AND ");
        const [[{ total }], items] = await Promise.all([
            this.rows<{ total: string }>(`SELECT count(*) AS total FROM products p WHERE ${where}`, values) as Promise<[{ total: string }]>,
            this.rows<{ id: string; basePrice: string; minPrice: string | null; maxPrice: string | null; images: unknown;
                variantCount: number; available: string; updatedAt: Date }>(
                `SELECT p.id, p.name, p.slug, p.status, p.product_kind AS "productKind", p.category_id AS "categoryId", c.name AS "categoryName",
                    p.base_price AS "basePrice", p.images, p.updated_at AS "updatedAt", sold.*
                 FROM (SELECT * FROM products p WHERE ${where} ORDER BY p.created_at DESC, p.id DESC LIMIT ? OFFSET ?) p
                 JOIN categories c ON c.store_id = p.store_id AND c.id = p.category_id
                 CROSS JOIN LATERAL (
                    SELECT count(*)::int AS "variantCount", min(COALESCE(v.price_override, p.base_price)) AS "minPrice",
                        max(COALESCE(v.price_override, p.base_price)) AS "maxPrice",
                        COALESCE(sum((SELECT sum(i.stock) FROM inventories i WHERE i.store_id = v.store_id AND i.product_variant_id = v.id))
                            - sum(COALESCE((SELECT sum(r.quantity) FROM inventories i JOIN inventory_reservations r
                                ON r.store_id = i.store_id AND r.inventory_id = i.id AND r.status = 'active'
                                WHERE i.store_id = v.store_id AND i.product_variant_id = v.id), 0)), 0) AS available
                    FROM product_variants v WHERE v.store_id = p.store_id AND v.product_id = p.id AND v.status = 'active'
                 ) sold ORDER BY p.created_at DESC, p.id DESC`, [...values, limit, (page - 1) * limit]),
        ]);
        return { page, limit, totalItems: Number(total), items: items.map(({ images, ...item }) => ({
            ...item, basePrice: serializeMoney(item.basePrice), minPrice: serializeMoney(item.minPrice ?? item.basePrice),
            maxPrice: serializeMoney(item.maxPrice ?? item.basePrice), available: Number(item.available),
            image: toCatalogPublicImages(images)[0] ?? null })) };
    }

    async read(scope: StoreScope, id: string) {
        const key = [scope.storeId, id];
        const [[product], options, values, variants, stock] = await Promise.all([
            this.rows<{ id: string; basePrice: string; images: unknown }>(`SELECT id, version, name, slug, description,
                category_id AS "categoryId", status, product_kind AS "productKind", base_price AS "basePrice", attributes, images
                FROM products WHERE store_id = ? AND id = ?`, key),
            this.rows<OptionRow>("SELECT id, code, label FROM product_options WHERE store_id = ? AND product_id = ? ORDER BY sort_order, id", key),
            this.rows<ValueRow>(`SELECT id, option_id AS "optionId", code, label, numeric_value AS "numericValue"
                FROM product_option_values WHERE store_id = ? AND product_id = ? ORDER BY sort_order, id`, key),
            this.rows<VariantRow>(`SELECT v.id, v.sku, v.status, v.price_override AS "priceOverride", ${choiceCodes("v")} AS choices, ${isUsed("v")} AS used
                FROM product_variants v WHERE v.store_id = ? AND v.product_id = ? ORDER BY v.id`, key),
            this.rows<StockRow>(`SELECT i.product_variant_id AS "variantId", i.branch_id AS "branchId", i.stock AS "onHand",
                COALESCE((SELECT sum(r.quantity) FROM inventory_reservations r
                    WHERE r.store_id = i.store_id AND r.inventory_id = i.id AND r.status = 'active'), 0)::int AS reserved
                FROM inventories i JOIN product_variants v ON v.store_id = i.store_id AND v.id = i.product_variant_id
                WHERE v.store_id = ? AND v.product_id = ? ORDER BY i.branch_id`, key),
        ]);
        if (!product) throw notFound();
        const shown = (value: ValueRow): ProductChoice => value.numericValue === null ? value.label : Number(value.numericValue);
        const byCode = new Map(options.map((option) => [option.code, values.filter(({ optionId }) => optionId === option.id)]));
        const document = ({ id: variantId, sku, priceOverride, choices }: VariantRow) => ({
            id: variantId, sku, priceOverride: priceOverride === null ? null : serializeMoney(priceOverride),
            choices: Object.fromEntries(options.flatMap(({ code }) => {
                const value = byCode.get(code)!.find((item) => item.code === choices[code]);
                return value ? [[code, shown(value)]] : [];
            })),
            stock: stock.filter((row) => row.variantId === variantId)
                .map(({ branchId, onHand, reserved }) => ({ branchId, onHand, reserved, available: onHand - reserved })),
        });
        const active = variants.filter(({ status }) => status === "active");
        const retired = variants.filter(({ status }) => status !== "active");
        // A value that only retired SKUs still have is not offered any more.
        const picks = (list: VariantRow[], option: string, value: string) => list.some(({ choices }) => choices[option] === value);
        return {
            ...product, basePrice: serializeMoney(product.basePrice), images: toCatalogPublicImages(product.images),
            optionsLocked: variants.some(({ used }) => used),
            options: options.map(({ code, label }) => ({ axis: code, label, values: byCode.get(code)!
                .filter((value) => picks(active, code, value.code) || !picks(retired, code, value.code)).map(shown) })),
            variants: active.map(document), retired: retired.map(document),
        };
    }

    /** Creates a product, or replaces the one with this id if nobody changed it since `input.version`. */
    async save(scope: StoreScope, input: ProductWrite, id?: string): Promise<string> {
        try {
            return await retryV2Transaction(() => this.persistence.inTransaction((transaction) => this.write(scope, input, id, transaction)));
        } catch (error) {
            if (error instanceof UniqueConstraintError) {
                const rule = violatedUniqueConstraint(error) ?? "";
                if (rule.startsWith("uq_product_variants")) throw new RequestProblem(409, "SKU_TAKEN");
                if (rule.startsWith("uq_products")) throw new RequestProblem(409, "SLUG_TAKEN");
            }
            // Someone put a SKU we were deleting into a cart at that moment. Trying again keeps it.
            if (error instanceof ForeignKeyConstraintError) throw new RequestProblem(409, "VERSION_CONFLICT");
            throw error;
        }
    }

    private async write({ storeId }: StoreScope, input: ProductWrite, id: string | undefined, transaction: Transaction): Promise<string> {
        const { spec, slug, version, ...head } = input;
        const [category] = await this.rows("SELECT id FROM categories WHERE store_id = ? AND id = ? FOR KEY SHARE", [storeId, head.categoryId], transaction);
        if (!category) throw new RequestProblem(404, "CATEGORY_NOT_FOUND");
        const model = getCatalogModel<ProductAttributes>(this.persistence, "Product");
        const content = { ...head, productKind: spec.productKind, attributes: spec.attributes, basePrice: spec.basePrice ?? "0" };
        const slugTaken = async (value: string) => (await this.rows("SELECT 1 FROM products WHERE store_id = ? AND slug = ? AND id IS DISTINCT FROM ?",
            [storeId, value, id ?? null], transaction)).length > 0;
        if (slug && await slugTaken(slug)) throw new RequestProblem(409, "SLUG_TAKEN", [{ path: ["slug"], code: "slug_taken" }]);

        let product = id ? await model.findOne({ where: { storeId, id }, transaction, lock: transaction.LOCK.UPDATE }) : null;
        if (id) {
            if (!product) throw notFound();
            if (product.dataValues.version !== version) throw new RequestProblem(409, "VERSION_CONFLICT");
            if (head.status === "draft" && product.dataValues.status !== "draft") throw new RequestProblem(409, "ALREADY_PUBLISHED");
            await product.update({ ...content, ...(slug ? { slug } : {}), ...nextProductVersion(product.dataValues) }, { transaction });
        } else {
            const plain = slugFor(head.name), now = new Date();
            product = await model.create({ ...content, storeId, version: "1", images: null, createdAt: now, updatedAt: now,
                slug: slug ?? (await slugTaken(plain) ? `${plain}-${randomUUID().slice(0, 8)}` : plain) }, { transaction });
        }
        const productId = String(product!.dataValues.id);
        await this.writeChoices(storeId, productId, spec, transaction);
        await appendCatalogProductEvent(this.persistence, transaction, product!.dataValues,
            head.status === "inactive" ? "catalog.product.deleted" : "catalog.product.upserted");
        return productId;
    }

    /** Makes the choices and SKUs of a product what the form says, keeping every SKU that already means the same thing. */
    private async writeChoices(storeId: string, productId: string, spec: ProductSpec, transaction: Transaction): Promise<void> {
        const own = [storeId, productId];
        const run = (sql: string, replacements: unknown[]) => this.persistence.sequelize.query(sql, { replacements, transaction });
        const axes = kindByCode(spec.productKind)!.axes;
        const wanted = spec.options.map(({ axis, values }, sortOrder) => ({ code: axis, label: axes[axis]!.label, sortOrder,
            values: values.map((value, index) => ({ ...optionValue(axes[axis]!, value), sortOrder: index })) }));
        const skus = spec.variants.map(({ sku, choices, priceOverride }) => {
            const codes = Object.fromEntries(Object.entries(choices).map(([axis, value]) => [axis, optionValue(axes[axis]!, value).code]));
            return { sku, codes, priceOverride: priceOverride ?? null };
        });

        await run("SELECT id FROM product_variants WHERE store_id = ? AND product_id = ? ORDER BY id FOR UPDATE", own);
        const current = await this.rows<VariantRow>(`SELECT v.id, v.sku, ${choiceCodes("v")} AS choices, ${isUsed("v")} AS used
            FROM product_variants v WHERE v.store_id = ? AND v.product_id = ? ORDER BY v.id`, own, transaction);
        const axesNow = await this.rows<OptionRow>("SELECT id, code FROM product_options WHERE store_id = ? AND product_id = ?", own, transaction);
        const names = (list: readonly { code: string }[]) => list.map(({ code }) => code).sort().join();
        if (names(axesNow) !== names(wanted) && current.some(({ used }) => used)) throw new RequestProblem(409, "OPTIONS_LOCKED");

        const byCombination = new Map(current.map((variant) => [combination(variant.choices), variant]));
        const plan = skus.map((item) => ({ ...item, id: byCombination.get(combination(item.codes))?.id ?? null }));
        const kept = new Set(plan.flatMap((item) => item.id ? [item.id] : []));
        const gone = current.filter((variant) => !kept.has(variant.id));

        if (skus.length > 0) {
            const taken = new Set((await this.rows<{ sku: string }>(`SELECT lower(sku) AS sku FROM product_variants
                WHERE store_id = ? AND lower(sku) IN (?) AND NOT (product_id = ? AND id = ANY(CAST(ARRAY[?]::text[] AS bigint[])))`,
            [storeId, skus.map(({ sku }) => sku.toLowerCase()), productId,
                [...kept, ...gone.filter(({ used }) => !used).map((variant) => variant.id), "0"]], transaction)).map(({ sku }) => sku));
            const details = skus.flatMap(({ sku }, index) => taken.has(sku.toLowerCase()) ? [{ path: ["variants", index, "sku"], code: "sku_taken" }] : []);
            if (details.length > 0) throw new RequestProblem(409, "SKU_TAKEN", details);
        }

        const unused = gone.filter(({ used }) => !used).map((variant) => variant.id);
        const retired = gone.filter(({ used }) => used).map((variant) => variant.id);
        if (unused.length > 0) {
            await run("DELETE FROM variant_values WHERE store_id = ? AND product_id = ? AND variant_id IN (?)", [...own, unused]);
            await run("DELETE FROM product_variants WHERE store_id = ? AND product_id = ? AND id IN (?)", [...own, unused]);
        }
        if (retired.length > 0) await run(`UPDATE product_variants SET status = 'inactive', updated_at = statement_timestamp()
            WHERE store_id = ? AND product_id = ? AND id IN (?) AND status <> 'inactive'`, [...own, retired]);

        const wantedValues = JSON.stringify(wanted.flatMap(({ code: axis, values }) => values.map((value) => ({ axis, ...value }))));
        await run(`DELETE FROM product_option_values x USING product_options o
            WHERE x.store_id = ? AND x.product_id = ? AND o.store_id = x.store_id AND o.id = x.option_id
              AND NOT EXISTS (SELECT 1 FROM variant_values picked WHERE picked.store_id = x.store_id AND picked.product_id = x.product_id
                  AND picked.option_id = x.option_id AND picked.value_id = x.id)
              AND NOT EXISTS (SELECT 1 FROM jsonb_to_recordset(CAST(? AS jsonb)) AS w(axis text, code text) WHERE w.axis = o.code AND w.code = x.code)`,
        [...own, wantedValues]);
        await run("DELETE FROM product_options WHERE store_id = ? AND product_id = ? AND code NOT IN (?)", [...own, [...wanted.map(({ code }) => code), ""]]);
        await run(`INSERT INTO product_options (store_id, product_id, code, label, sort_order)
            SELECT ?, ?, w.code, w.label, w."sortOrder" FROM jsonb_to_recordset(CAST(? AS jsonb)) AS w(code text, label text, "sortOrder" int)
            ON CONFLICT (store_id, product_id, code) DO UPDATE SET label = EXCLUDED.label, sort_order = EXCLUDED.sort_order`,
        [...own, JSON.stringify(wanted)]);
        await run(`INSERT INTO product_option_values (store_id, product_id, option_id, code, label, numeric_value, sort_order)
            SELECT o.store_id, o.product_id, o.id, w.code, w.label, w."numericValue", w."sortOrder"
            FROM jsonb_to_recordset(CAST(? AS jsonb)) AS w(axis text, code text, label text, "numericValue" numeric, "sortOrder" int)
            JOIN product_options o ON o.store_id = ? AND o.product_id = ? AND o.code = w.axis
            ON CONFLICT (store_id, product_id, option_id, code)
            DO UPDATE SET label = EXCLUDED.label, numeric_value = EXCLUDED.numeric_value, sort_order = EXCLUDED.sort_order`, [wantedValues, ...own]);

        const ids = new Map((await this.rows<{ axis: string; code: string; optionId: string; valueId: string }>(
            `SELECT o.code AS axis, x.code, o.id AS "optionId", x.id AS "valueId" FROM product_options o
             JOIN product_option_values x ON x.store_id = o.store_id AND x.product_id = o.product_id AND x.option_id = o.id
             WHERE o.store_id = ? AND o.product_id = ?`, own, transaction)).map((row) => [JSON.stringify([row.axis, row.code]), row]));
        const rows = JSON.stringify(plan.map(({ id, sku, priceOverride, codes }) => {
            const picks = Object.entries(codes).map((pair) => ids.get(JSON.stringify(pair))!)
                .sort((a, b) => BigInt(a.optionId) < BigInt(b.optionId) ? -1 : 1);
            return { id, sku, priceOverride, picks, optionKey: picks.map(({ optionId, valueId }) => `${optionId}=${valueId}`).join("|") || "default" };
        }));
        const list = `jsonb_to_recordset(CAST(? AS jsonb)) AS w(id bigint, sku text, "priceOverride" numeric, "optionKey" text, picks jsonb)`;
        // Two SKUs may swap their codes, so every changed code first steps aside.
        await run(`UPDATE product_variants v SET sku = '~' || v.id FROM ${list}
            WHERE v.store_id = ? AND v.product_id = ? AND v.id = w.id AND v.sku <> w.sku`, [rows, ...own]);
        await run(`UPDATE product_variants v SET sku = w.sku, price_override = w."priceOverride", status = 'active', updated_at = statement_timestamp()
            FROM ${list} WHERE v.store_id = ? AND v.product_id = ? AND v.id = w.id`, [rows, ...own]);
        await run(`INSERT INTO product_variants (store_id, product_id, option_key, price_override, sku, status, created_at, updated_at)
            SELECT ?, ?, w."optionKey", w."priceOverride", w.sku, 'active', statement_timestamp(), statement_timestamp()
            FROM ${list} WHERE w.id IS NULL`, [...own, rows]);
        await run(`INSERT INTO variant_values (store_id, product_id, variant_id, option_id, value_id)
            SELECT v.store_id, v.product_id, v.id, p."optionId", p."valueId" FROM ${list}
            JOIN product_variants v ON v.store_id = ? AND v.product_id = ? AND v.option_key = w."optionKey"
            CROSS JOIN LATERAL jsonb_to_recordset(w.picks) AS p("optionId" bigint, "valueId" bigint)
            WHERE w.id IS NULL`, [rows, ...own]);
    }
}
