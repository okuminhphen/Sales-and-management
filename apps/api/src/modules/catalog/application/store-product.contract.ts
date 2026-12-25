import { z } from "zod";
import { plainParagraph, plainText } from "../../../shared/contracts/plain-text.js";
import { serializeMoney } from "../../../shared/contracts/database-scalars.js";
import { invalidInput, problemDetails, type ProblemDetail } from "../../../shared/http/data-endpoint.js";
import { entityId } from "../../stores/application/studio.contract.js";
import { filtersOf, kindCodes, productProfiles, solutionProfiles,
    type Field, type Fields, type ProductProfile, type Solution } from "./product-profiles.js";
import { MAX_VARIANTS, productSchema, type ProductSpec } from "./product-spec.js";

const slug = z.string().trim().toLowerCase().max(200).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const header = z.object({
    name: plainText(1, 255),
    slug: slug.optional(),
    description: z.union([z.literal("").transform(() => null), plainParagraph(1, 5000)]).nullable().default(null),
    categoryId: entityId,
    status: z.enum(["draft", "active", "inactive"]),
});
const versioned = header.extend({ version: entityId });

export type ProductWrite = Omit<z.infer<typeof header>, "slug"> & { slug?: string; version?: string; spec: ProductSpec };

/**
 * Reads a whole product from the form. The profile belongs to the category, so the caller looks it up:
 * `profileOf` refuses a category that is not of this shop.
 */
export const readProductWrite = async (body: unknown, isNew: boolean,
    profileOf: (categoryId: string) => Promise<ProductProfile>): Promise<ProductWrite> => {
    const schema: z.ZodType<z.infer<typeof header> & { version?: string }> = isNew ? header : versioned;
    const input = z.record(z.string(), z.unknown()).parse(body);
    const head = schema.safeParse(input);
    const details: ProblemDetail[] = head.success ? [] : problemDetails(head.error);
    const categoryId = entityId.safeParse(input.categoryId);
    if (!categoryId.success) throw invalidInput(details);
    const rest = Object.fromEntries(Object.entries(input).filter(([key]) => !(key in (isNew ? header : versioned).shape)));
    // Only what is on sale has to be complete.
    const spec = productSchema(await profileOf(categoryId.data), input.status === "active" ? "sell" : "draft").safeParse(rest);
    if (!spec.success) details.push(...problemDetails(spec.error));
    if (!head.success || !spec.success) throw invalidInput(details);
    return { ...head.data, spec: spec.data };
};

const described = (fields: Fields) => Object.entries(fields).map(([code, field]) => ({ code, ...field }));

/** What the product form needs to know about one category. */
export const formSchema = (profile: ProductProfile) => ({
    profile, maxVariants: MAX_VARIANTS,
    kinds: Object.entries(productProfiles[profile]).map(([code, kind]) => ({
        code, label: kind.label, needsAxis: kind.needsAxis ?? false, comparable: kind.comparable ?? false,
        required: described(kind.required), optional: described(kind.optional), axes: described(kind.axes),
    })),
});

const count = (fallback: number, max: number) => z.string().regex(/^[1-9]\d{0,6}$/).transform(Number).pipe(z.number().max(max)).default(fallback);
const paging = { page: count(1, 1_000_000), limit: count(20, 100) };

export const officeListQuery = z.strictObject({
    ...paging,
    status: z.enum(["draft", "active", "inactive"]).optional(),
    categoryId: entityId.optional(),
    q: z.string().trim().max(100).optional(),
});
export type OfficeListQuery = z.infer<typeof officeListQuery>;

const money = z.string().regex(/^\d{1,15}(?:\.\d{1,4})?$/).transform((value) => serializeMoney(value));
const shopListQuery = z.object({
    ...paging,
    /** Goods picked by hand, shown in the order they are named. */
    id: z.preprocess((value) => typeof value === "string" ? [value] : value, z.array(entityId).min(1).max(12).optional()),
    categoryId: entityId.optional(),
    branchId: entityId.optional(),
    productKind: z.enum(kindCodes).optional(),
    minPrice: money.optional(),
    maxPrice: money.optional(),
    inStock: z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
    q: z.string().trim().max(100).optional(),
    sort: z.enum(["newest", "name_asc", "price_asc", "price_desc"]).default("newest"),
});
export type FieldFilter = { code: string; on: "attribute" | "choice"; how: "match" | "atMost"; numeric: boolean; values: (string | number)[] };
export type ShopListQuery = z.infer<typeof shopListQuery> & { filters: FieldFilter[] };

const filterValue = (field: Field): z.ZodType<string | number> => {
    switch (field.type) {
        case "number": return z.string().regex(/^\d{1,9}(?:\.\d{1,2})?$/).transform(Number);
        case "choice": return z.enum(Object.keys(field.choices));
        default: return z.string().trim().min(1).max(60).transform((value) => value.normalize("NFC").replace(/\s+/g, " ").toLowerCase());
    }
};

export type ShopGoods = { solution: Solution; profile: ProductProfile | null };
/**
 * What a customer can filter by. A shop with one solution can filter by all of its fields. A general shop shows
 * the fields of the chosen group only, because a size means nothing between a shirt and a table.
 */
export const shopFilters = ({ solution, profile }: ShopGoods) =>
    filtersOf(profile ? [profile] : solution === "general" ? [] : solutionProfiles[solution]);

const sizeOf = (label: string): number | null => {
    const found = /^(\d*)(X*)([SML])$/i.exec(label);
    if (!found) return null;
    const step = 1 + (Number(found[1]) || found[2]!.length);
    return { S: -step, M: 0, L: step }[found[3]!.toUpperCase() as "S" | "M" | "L"];
};
/** Numbers grow, letter sizes go from XS to 3XL, everything else is alphabetical. */
export const byReading = (left: string, right: string): number => {
    const [a, b] = [sizeOf(left), sizeOf(right)];
    return a !== null && b !== null ? a - b : left.localeCompare(right, "vi", { numeric: true });
};

export const readShopList = (query: Record<string, unknown>, shop: ShopGoods): ShopListQuery => {
    const known = shopFilters(shop);
    const base = shopListQuery.safeParse(query);
    const details: ProblemDetail[] = base.success ? [] : problemDetails(base.error);
    const filters: FieldFilter[] = [];
    for (const [code, raw] of Object.entries(query)) {
        if (code in shopListQuery.shape) continue;
        const filter = known.get(code);
        if (!filter) { details.push({ path: [code], code: "unknown_filter" }); continue; }
        const { field, on } = filter;
        const values = z.array(filterValue(field)).min(1).max(field.filter === "atMost" ? 1 : 20).safeParse(Array.isArray(raw) ? raw : [raw]);
        if (!values.success) { details.push({ path: [code], code: "invalid_filter" }); continue; }
        filters.push({ code, on, how: field.filter!, numeric: field.type === "number", values: values.data });
    }
    if (!base.success || details.length > 0) throw invalidInput(details);
    return { ...base.data, filters };
};
