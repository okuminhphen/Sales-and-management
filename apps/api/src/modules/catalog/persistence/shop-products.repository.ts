import { QueryTypes } from "sequelize";
import type { V2Persistence } from "../../../database/v2/persistence.js";
import { serializeMoney } from "../../../shared/contracts/database-scalars.js";
import { RequestProblem } from "../../../shared/http/data-endpoint.js";
import { plainSql, wordPatterns } from "../../../shared/persistence/plain-search.js";
import type { StoreScope } from "../../stores/application/store-scope.js";
import { toCatalogPublicImages } from "../application/catalog-public-media.js";
import { kindByCode, type Fields } from "../application/product-profiles.js";
import { byReading, shopFilters, type FieldFilter, type ShopGoods, type ShopListQuery } from "../application/store-product.contract.js";
import { displayValue } from "../application/variant-choices.js";

const price = "COALESCE(v.price_override, p.base_price)";
/** One branch that hands over orders has a unit nobody holds. Stock spread over branches cannot be collected at once. */
export const inStock = (variant: string, atBranch: boolean) => `EXISTS (
    SELECT 1 FROM inventories i JOIN branches b ON b.store_id = i.store_id AND b.id = i.branch_id AND b.pickup_enabled
    WHERE i.store_id = ${variant}.store_id AND i.product_variant_id = ${variant}.id ${atBranch ? "AND i.branch_id = ?" : ""}
      AND i.stock > COALESCE((SELECT sum(r.quantity) FROM inventory_reservations r
          WHERE r.store_id = i.store_id AND r.inventory_id = i.id AND r.status = 'active'), 0))`;

const inGroup = `p.category_id IN (WITH RECURSIVE tree AS (SELECT id FROM categories WHERE store_id = ? AND id = ?
    UNION SELECT c.id FROM categories c JOIN tree ON c.parent_id = tree.id WHERE c.store_id = ?) SELECT id FROM tree)`;

const condition = ({ code, on, how, numeric, values }: FieldFilter): { sql: string; values: unknown[] } => {
    if (on === "choice") return { values: [code, values], sql: `EXISTS (SELECT 1 FROM variant_values picked
        JOIN product_options o ON o.store_id = picked.store_id AND o.id = picked.option_id AND o.code = ?
        JOIN product_option_values x ON x.store_id = picked.store_id AND x.id = picked.value_id
        WHERE picked.store_id = v.store_id AND picked.product_id = v.product_id AND picked.variant_id = v.id
          AND ${numeric ? "x.numeric_value" : "x.code"} IN (?))` };
    const attribute = numeric ? "CAST(p.attributes ->> ? AS numeric)" : "lower(p.attributes ->> ?)";
    return how === "atMost" ? { sql: `${attribute} <= ?`, values: [code, values[0]] } : { sql: `${attribute} IN (?)`, values: [code, values] };
};

/** What a product is, in words and in the order its kind declares. */
const specsOf = (productKind: string | null, attributes: Record<string, unknown>) => {
    const kind = kindByCode(productKind);
    const fields: Fields = { ...kind?.required, ...kind?.optional };
    return Object.entries(fields).flatMap(([code, field]) => code in attributes && field.type !== "sizeGuide"
        ? [{ code, label: field.label, value: displayValue(field, attributes[code]) }] : []);
};

type ListRow = { id: string; name: string; slug: string; productKind: string | null; categoryId: string; attributes: Record<string, unknown>; images: unknown;
    minPrice: string; maxPrice: string; inStock: boolean; total: string };
const order = { newest: "found.created_at DESC, found.id DESC", name_asc: "found.plain_name, found.id", price_asc: `found."minPrice", found.id`, price_desc: `found."maxPrice" DESC, found.id` };

/** Products as customers see them: on sale, with at least one SKU on sale, and without SKU codes or stock counts. */
type ShopFilter = { code: string; label: string } & (
    | { how: "match"; values: { code: string; label: string }[] }
    | { how: "atMost"; unit: string; min: number; max: number });

export class ShopProductsRepository {
    constructor(private readonly persistence: V2Persistence) {}

    private rows<T extends object>(sql: string, replacements: unknown[]): Promise<T[]> {
        return this.persistence.sequelize.query<T>(sql, { replacements, type: QueryTypes.SELECT });
    }

    /** What this shop sells, and the form of the chosen group. */
    async shopOf(scope: StoreScope, categoryId?: string): Promise<ShopGoods> {
        const [shop] = await this.rows<ShopGoods>(
            `SELECT s.code AS solution, (SELECT p.code FROM categories c JOIN industry_profiles p ON p.id = c.catalog_profile_id
                WHERE c.store_id = stores.id AND c.id = ?) AS profile
             FROM stores JOIN industry_profiles s ON s.id = stores.industry_profile_id WHERE stores.id = ?`,
            [categoryId ?? null, scope.storeId]);
        if (!shop) throw new RequestProblem(404, "STORE_NOT_FOUND");
        if (categoryId && !shop.profile) throw new RequestProblem(404, "CATEGORY_NOT_FOUND");
        return shop;
    }

    private async checkBranch(scope: StoreScope, branchId?: string): Promise<void> {
        if (branchId && (await this.rows("SELECT 1 FROM branches WHERE store_id = ? AND id = ? AND pickup_enabled", [scope.storeId, branchId])).length === 0) {
            throw new RequestProblem(404, "PICKUP_BRANCH_NOT_FOUND");
        }
    }

    async list(scope: StoreScope, query: ShopListQuery) {
        const { page, limit, branchId, categoryId, sort } = query;
        await this.checkBranch(scope, branchId);
        const conditions = ["p.store_id = ?", "p.status = 'active'", "v.status = 'active'"], values: unknown[] = [scope.storeId];
        const add = (sql: string, ...more: unknown[]) => { conditions.push(sql); values.push(...more); };
        if (query.id) add("p.id IN (?)", query.id);
        if (categoryId) add(inGroup, scope.storeId, categoryId, scope.storeId);
        if (query.productKind) add("p.product_kind = ?", query.productKind);
        for (const pattern of wordPatterns(query.q ?? "")) add(`${plainSql("p.name")} LIKE ?`, pattern);
        // Every condition below reads the same SKU, so one SKU has to meet all of them.
        for (const filter of query.filters) {
            const { sql, values: more } = condition(filter);
            add(sql, ...more);
        }
        if (query.minPrice) add(`${price} >= CAST(? AS numeric)`, query.minPrice);
        if (query.maxPrice) add(`${price} <= CAST(? AS numeric)`, query.maxPrice);
        if (query.inStock) add(inStock("v", Boolean(branchId)), ...(branchId ? [branchId] : []));
        const found = `SELECT p.store_id, p.id, p.created_at, ${plainSql("p.name")} AS plain_name, min(${price}) AS "minPrice", max(${price}) AS "maxPrice", array_agg(v.id) AS skus
            FROM products p JOIN product_variants v ON v.store_id = p.store_id AND v.product_id = p.id
            WHERE ${conditions.join(" AND ")} GROUP BY p.store_id, p.id`;
        const [by, chosen] = query.id ? [`array_position(CAST(ARRAY[${query.id.map(() => "?").join(", ")}] AS bigint[]), found.id)`, query.id] : [order[sort], []];
        const items = await this.rows<ListRow>(
            `WITH found AS (${found}), page AS (SELECT found.*, count(*) OVER () AS total FROM found ORDER BY ${by} LIMIT ? OFFSET ?)
             SELECT found.id, p.name, p.slug, p.product_kind AS "productKind", p.category_id AS "categoryId", p.attributes, p.images,
                found."minPrice", found."maxPrice", found.total, EXISTS (SELECT 1 FROM product_variants v
                    WHERE v.store_id = found.store_id AND v.id = ANY(found.skus) AND ${inStock("v", Boolean(branchId))}) AS "inStock"
             FROM page found JOIN products p ON p.store_id = found.store_id AND p.id = found.id ORDER BY ${by}`,
            [...values, ...chosen, limit, (page - 1) * limit, ...(branchId ? [branchId] : []), ...chosen]);
        // The total comes with the rows. A page after the last one has none, so it asks again.
        const total = items[0]?.total ?? (page === 1 ? 0 : (await this.rows<{ total: string }>(`SELECT count(*) AS total FROM (${found}) found`, values))[0]!.total);
        return { page, limit, totalItems: Number(total), items: items.map(({ total: _total, images, attributes, ...item }) => ({
            ...item, specs: specsOf(item.productKind, attributes).slice(0, 3), minPrice: serializeMoney(item.minPrice), maxPrice: serializeMoney(item.maxPrice), image: toCatalogPublicImages(images)[0] ?? null })) };
    }

    /** What the goods on sale can be filtered by. A group includes the groups below it. */
    async filters(scope: StoreScope, categoryId?: string) {
        const fields = shopFilters(await this.shopOf(scope, categoryId));
        const codes = (on: "attribute" | "choice") => [...fields].filter(([, filter]) => filter.on === on).map(([code]) => code);
        const onSale = `p.store_id = ? AND p.status = 'active' AND v.status = 'active' ${categoryId ? `AND ${inGroup}` : ""}`;
        const goods = categoryId ? [scope.storeId, scope.storeId, categoryId, scope.storeId] : [scope.storeId];
        const sold = "products p JOIN product_variants v ON v.store_id = p.store_id AND v.product_id = p.id";
        type Found = { code: string; value: string; label: string };
        const search = (on: "attribute" | "choice", sql: (names: string) => string) => {
            const names = codes(on);
            return names.length === 0 ? [] : this.rows<Found>(sql(names.map(() => "?").join(", ")), [...names, ...goods]);
        };
        const [categories, [prices], attributes, choices] = await Promise.all([
            this.rows<{ id: string; count: number }>(`SELECT p.category_id AS id, count(DISTINCT p.id)::int AS count FROM ${sold}
                WHERE p.store_id = ? AND p.status = 'active' AND v.status = 'active' GROUP BY p.category_id ORDER BY p.category_id`, [scope.storeId]),
            this.rows<{ minPrice: string | null; maxPrice: string | null }>(
                `SELECT min(${price}) AS "minPrice", max(${price}) AS "maxPrice" FROM ${sold} WHERE ${onSale}`, goods),
            search("attribute", (names) => `SELECT key.code, lower(p.attributes ->> key.code) AS value, min(p.attributes ->> key.code) AS label
                FROM ${sold} JOIN unnest(CAST(ARRAY[${names}] AS text[])) AS key(code) ON p.attributes ->> key.code IS NOT NULL
                WHERE ${onSale} GROUP BY key.code, lower(p.attributes ->> key.code) ORDER BY count(DISTINCT p.id) DESC`),
            search("choice", (names) => `SELECT o.code, COALESCE(CAST(trim_scale(x.numeric_value) AS text), x.code) AS value, min(x.label) AS label
                FROM ${sold} JOIN variant_values picked ON picked.store_id = v.store_id AND picked.product_id = v.product_id AND picked.variant_id = v.id
                JOIN product_options o ON o.store_id = picked.store_id AND o.id = picked.option_id AND o.code IN (${names})
                JOIN product_option_values x ON x.store_id = picked.store_id AND x.id = picked.value_id
                WHERE ${onSale} GROUP BY o.code, COALESCE(CAST(trim_scale(x.numeric_value) AS text), x.code) ORDER BY count(DISTINCT p.id) DESC`),
        ]);
        return {
            categories, minPrice: prices?.minPrice ? serializeMoney(prices.minPrice) : null, maxPrice: prices?.maxPrice ? serializeMoney(prices.maxPrice) : null,
            filters: [...fields].flatMap(([code, { field, on }]): ShopFilter[] => {
                const found = (on === "attribute" ? attributes : choices).filter((row) => row.code === code);
                if (found.length === 0) return [];
                const numbers = found.map(({ value }) => Number(value));
                return field.filter === "atMost" && field.type === "number"
                    ? [{ code, label: field.label, how: "atMost", unit: field.unit, min: Math.min(...numbers), max: Math.max(...numbers) }]
                    : [{ code, label: field.label, how: "match", values: found.slice(0, 50).map(({ value, label }) => ({ code: value,
                        label: on === "choice" ? label : displayValue(field, field.type === "number" ? Number(value) : label) }))
                        .sort((a, b) => byReading(a.label, b.label)) }];
            }),
        };
    }

    async read(scope: StoreScope, productId: string, branchId?: string) {
        await this.checkBranch(scope, branchId);
        const [product] = await this.rows<{ id: string; name: string; slug: string; description: string | null; productKind: string | null;
            attributes: Record<string, unknown>; images: unknown; category: { id: string; name: string; slug: string } }>(
            `SELECT p.id, p.name, p.slug, p.description, p.product_kind AS "productKind", p.attributes, p.images,
                jsonb_build_object('id', CAST(c.id AS text), 'name', c.name, 'slug', c.slug) AS category
             FROM products p JOIN categories c ON c.store_id = p.store_id AND c.id = p.category_id
             WHERE p.store_id = ? AND p.id = ? AND p.status = 'active'`, [scope.storeId, productId]);
        const key = [scope.storeId, productId];
        const [variants, options] = product ? await Promise.all([
            this.rows<{ id: string; choices: Record<string, string>; price: string; inStock: boolean }>(
                `SELECT v.id, ${price} AS price, ${inStock("v", Boolean(branchId))} AS "inStock",
                    COALESCE((SELECT jsonb_object_agg(o.code, x.code) FROM variant_values picked
                        JOIN product_options o ON o.store_id = picked.store_id AND o.id = picked.option_id
                        JOIN product_option_values x ON x.store_id = picked.store_id AND x.id = picked.value_id
                        WHERE picked.store_id = v.store_id AND picked.product_id = v.product_id AND picked.variant_id = v.id), '{}') AS choices
                 FROM product_variants v JOIN products p ON p.store_id = v.store_id AND p.id = v.product_id
                 WHERE v.store_id = ? AND v.product_id = ? AND v.status = 'active' ORDER BY v.id`, [...(branchId ? [branchId] : []), ...key]),
            this.rows<{ option: string; label: string; code: string; value: string }>(
                `SELECT o.code AS option, o.label, x.code, x.label AS value FROM product_options o
                 JOIN product_option_values x ON x.store_id = o.store_id AND x.product_id = o.product_id AND x.option_id = o.id
                 WHERE o.store_id = ? AND o.product_id = ? ORDER BY o.sort_order, o.id, x.sort_order, x.id`, key),
        ]) : [[], []];
        if (!product || variants.length === 0) throw new RequestProblem(404, "PRODUCT_NOT_FOUND");

        const kind = kindByCode(product.productKind);
        const { sizeGuide } = product.attributes;
        const prices = variants.map((variant) => variant.price).sort((a, b) => Number(a) - Number(b));
        const { id, name, description, category } = product;
        return {
            id, name, slug: product.slug, description, category, images: toCatalogPublicImages(product.images),
            kind: kind && { code: product.productKind, label: kind.label, comparable: kind.comparable ?? false, selfTransport: kind.selfTransport ?? false },
            specs: specsOf(product.productKind, product.attributes),
            sizeGuide: sizeGuide ?? null,
            minPrice: serializeMoney(prices[0]), maxPrice: serializeMoney(prices.at(-1)),
            // Only values somebody can still pick.
            options: [...new Set(options.map(({ option }) => option))].map((option) => {
                const own = options.filter((row) => row.option === option && variants.some(({ choices }) => choices[option] === row.code));
                return { code: option, label: options.find((row) => row.option === option)!.label,
                    values: own.map(({ code, value }) => ({ code, label: value })) };
            }).filter(({ values }) => values.length > 0),
            variants: variants.map((variant) => ({ ...variant, price: serializeMoney(variant.price) })),
        };
    }
}
