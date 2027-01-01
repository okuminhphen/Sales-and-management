import { z } from "zod";
import { roundedDong } from "../../../shared/contracts/database-scalars.js";
import { plainText } from "../../../shared/contracts/plain-text.js";
import { productProfiles, type Field, type Fields, type Kind, type ProductProfile } from "./product-profiles.js";

/** A draft may be incomplete, but whatever it holds is already right. Selling needs all of it. */
export type ProductStage = "draft" | "sell";
export type ProductChoice = string | number;
export type ProductSpec = {
    productKind: string;
    basePrice?: string;
    attributes: Record<string, unknown>;
    options: { axis: string; values: ProductChoice[] }[];
    variants: { sku: string; choices: Record<string, ProductChoice>; priceOverride?: string }[];
};

export const MAX_VARIANTS = 100;
const words = (max: number) => plainText(1, max).overwrite((value) => value.normalize("NFC").replace(/\s+/g, " "));
/** Shoppers and owners read "Đen" and "đen" as one choice. */
const sameAs = (value: ProductChoice) => typeof value === "string" ? value.toLowerCase() : value;

const amount = z.string().regex(/^\d{1,15}(?:\.\d{1,4})?$/);
/** A sale price must round to 1..999999999999999 whole dong before vouchers. */
export const isSellablePrice = (value: string): boolean => {
    if (!amount.safeParse(value).success) return false;
    const rounded = roundedDong(value);
    return rounded > 0n && rounded < 1_000_000_000_000_000n;
};
const price = z.string().refine(isSellablePrice, "invalid_sale_price");
const measure = z.number().min(0.1).max(1000).multipleOf(0.1).optional();

const sizeGuide = z.array(z.strictObject({
    size: words(20), chestCm: measure, waistCm: measure, hipCm: measure, lengthCm: measure, footLengthCm: measure,
}).refine(({ size: _size, ...measures }) => Object.values(measures).some((value) => value !== undefined), "measure_required"))
    .min(1).max(30).superRefine((rows, context) => {
        const seen = new Set<ProductChoice>();
        rows.forEach(({ size }, index) => {
            if (seen.has(sameAs(size))) context.addIssue({ code: "custom", message: "duplicate_size", path: [index, "size"] });
            seen.add(sameAs(size));
        });
    });

function valueOf(field: Field): z.ZodType {
    switch (field.type) {
        case "text": return words(field.max);
        case "choice": return z.enum(Object.keys(field.choices));
        case "number": return z.number().min(field.min).max(field.max).multipleOf(field.step);
        case "sizeGuide": return sizeGuide;
    }
}

const shapeOf = (fields: Fields, needed: boolean) => Object.fromEntries(Object.entries(fields)
    .map(([code, field]) => [code, needed ? valueOf(field) : valueOf(field).optional()]));

const variant = z.strictObject({
    sku: z.string().trim().min(1).max(100),
    choices: z.record(z.string(), z.union([words(60), z.number()])),
    priceOverride: price.optional(),
});

/** Every SKU picks exactly one declared value per declared choice, and no two SKUs pick the same. */
function checkVariants({ options, variants }: ProductSpec, context: z.RefinementCtx<ProductSpec>): void {
    const report = (message: string, ...path: (string | number)[]) => context.addIssue({ code: "custom", message, path });
    const offered = new Map<string, Set<ProductChoice>>();
    options.forEach(({ axis, values }, index) => {
        if (offered.has(axis)) report("duplicate_axis", "options", index, "axis");
        const own = new Set<ProductChoice>();
        values.forEach((value, at) => {
            if (own.has(sameAs(value))) report("duplicate_value", "options", index, "values", at);
            own.add(sameAs(value));
        });
        offered.set(axis, own);
    });
    if (options.length === 0 && variants.length > 1) return report("single_variant_only", "variants");

    const skus = new Set<string>();
    const combinations = new Set<string>();
    variants.forEach(({ sku, choices }, index) => {
        if (skus.has(sku.toLowerCase())) report("duplicate_sku", "variants", index, "sku");
        skus.add(sku.toLowerCase());
        const axes = Object.keys(choices);
        if (axes.length !== offered.size) return report("choice_mismatch", "variants", index, "choices");
        const unknown = axes.filter((axis) => !offered.get(axis)?.has(sameAs(choices[axis])));
        for (const axis of unknown) report("unknown_value", "variants", index, "choices", axis);
        const combination = JSON.stringify([...offered.keys()].map((axis) => sameAs(choices[axis])));
        if (unknown.length === 0 && combinations.has(combination)) report("duplicate_choice", "variants", index, "choices");
        combinations.add(combination);
    });
}

/** SKUs keep the spelling the product declares, so later lookups are exact. */
const useDeclaredSpelling = (product: ProductSpec): ProductSpec => ({
    ...product,
    variants: product.variants.map((item) => ({
        ...item,
        choices: Object.fromEntries(product.options.map(({ axis, values }) =>
            [axis, values.find((value) => sameAs(value) === sameAs(item.choices[axis])) ?? item.choices[axis]])),
    })),
});

function kindSchema(code: string, kind: Kind, stage: ProductStage) {
    const selling = stage === "sell";
    const [first, ...rest] = Object.entries(kind.axes).map(([axis, field]) =>
        z.strictObject({ axis: z.literal(axis), values: z.array(valueOf(field) as z.ZodType<ProductChoice>).min(1) }));
    return z.strictObject({
        productKind: z.literal(code),
        basePrice: selling ? price : amount.optional(),
        attributes: z.strictObject({ ...shapeOf(kind.required, selling), ...shapeOf(kind.optional, false) }),
        options: z.array(z.discriminatedUnion("axis", [first, ...rest])).min(selling && kind.needsAxis ? 1 : 0),
        variants: z.array(variant).min(selling ? 1 : 0).max(MAX_VARIANTS),
    }).superRefine(checkVariants).transform(useDeclaredSpelling);
}

function profileSchema(profile: ProductProfile, stage: ProductStage): z.ZodType<ProductSpec> {
    const [first, ...rest] = Object.entries(productProfiles[profile]).map(([code, kind]) => kindSchema(code, kind, stage));
    return z.discriminatedUnion("productKind", [first, ...rest]);
}

const schemas = Object.fromEntries((Object.keys(productProfiles) as ProductProfile[]).map((profile) =>
    [profile, { draft: profileSchema(profile, "draft"), sell: profileSchema(profile, "sell") }],
)) as Record<ProductProfile, Record<ProductStage, z.ZodType<ProductSpec>>>;

/** The profile comes from the product's category on the server, never from the request. */
export const productSchema = (profile: ProductProfile, stage: ProductStage): z.ZodType<ProductSpec> => schemas[profile][stage];
