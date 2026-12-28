import { z } from "zod";
import { plainParagraph, plainText } from "../../../shared/contracts/plain-text.js";
import { v2EntityId } from "../../../shared/contracts/v2-entity-id.dto.js";
import {
    comparableKinds, filterFields, solutionProfiles, type Solution,
} from "../../catalog/application/product-profiles.js";
import { draftConfig } from "./studio.contract.js";

/**
 * Version 2 of the page a shop shows: blocks on the home page plus how lists and products are laid out.
 * Prices, stock and offers are never part of it. Version 1 stays as it is in studio.contract.ts.
 * Ids are only checked for shape here. Whoever saves a page must check they belong to the same shop.
 */
const title = plainText(2, 100);
const ids = z.array(v2EntityId).min(1).max(12).superRefine(noRepeats);
const limit = z.literal([4, 8, 12]);

function noRepeats(values: string[], context: z.RefinementCtx<string[]>): void {
    values.forEach((value, index) => {
        if (values.indexOf(value) !== index) context.addIssue({ code: "custom", message: "repeated", path: [index] });
    });
}

// Buttons lead to a page of the same shop. There is deliberately no place for a web address.
const label = plainText(2, 40);
const action = z.discriminatedUnion("to", [
    z.strictObject({ label, to: z.literal("products") }),
    z.strictObject({ label, to: z.literal("category"), categoryId: v2EntityId }),
    z.strictObject({ label, to: z.literal("product"), productId: v2EntityId }),
]);

const hero = z.strictObject({
    type: z.literal("hero"), style: z.enum(["photo", "plain"]), title, text: plainText(2, 200).optional(),
    imageAssetId: v2EntityId.optional(), imageAlt: plainText(1, 255).optional(), action: action.optional(),
});
const search = z.strictObject({ type: z.literal("search"), title });
const categories = z.strictObject({
    type: z.literal("categories"), title, style: z.enum(["tiles", "chips"]), categoryIds: ids.optional(),
});
const products = z.discriminatedUnion("source", [
    z.strictObject({ type: z.literal("products"), title, source: z.enum(["newest", "available"]), limit }),
    z.strictObject({ type: z.literal("products"), title, source: z.literal("category"), categoryId: v2EntityId, limit }),
    z.strictObject({ type: z.literal("products"), title, source: z.literal("picked"), productIds: ids }),
]);
const story = z.strictObject({
    type: z.literal("story"), title, text: plainParagraph(2, 600), imageAssetId: v2EntityId.optional(), imageAlt: plainText(1, 255).optional(),
});
const pickup = z.strictObject({ type: z.literal("pickup"), title });

const oncePerPage = new Set(["hero", "search", "compare", "pickup"]);

function configFor(solution: Solution) {
    const field = z.enum(filterFields(solution));
    const kinds = comparableKinds(solution);
    // The list of a general shop has no fields until a group is chosen, so its finder names the group.
    const group = (solution === "general" ? v2EntityId : v2EntityId.optional()) as z.ZodOptional<typeof v2EntityId>;
    const finder = z.strictObject({ type: z.literal("finder"), title, field, categoryId: group });
    const compare = z.strictObject({ type: z.literal("compare"), title, productKind: z.enum(kinds) });
    const block = z.discriminatedUnion("type", [
        hero, search, categories, products, finder, story, pickup, ...(kinds.length > 0 ? [compare] : []),
    ]);
    return z.strictObject({
        schemaVersion: z.literal(2),
        palette: draftConfig.shape.palette,
        fontPair: z.enum(["clean", "book"]),
        home: z.array(block).min(1).max(8).superRefine((blocks, context) => {
            const seen = new Set<string>();
            blocks.forEach(({ type }, index) => {
                if (oncePerPage.has(type) && seen.has(type)) context.addIssue({ code: "custom", message: "once_per_page", path: [index] });
                seen.add(type);
            });
        }),
        listing: z.strictObject({
            layout: z.enum(["portrait", "square", "wide", "rows"]),
            facets: z.array(field).superRefine(noRepeats),
        }),
        detail: z.strictObject({ layout: z.enum(["galleryFirst", "specsFirst"]) }),
    });
}

export type StorefrontConfig = z.infer<ReturnType<typeof configFor>>;
export type StorefrontBlock = StorefrontConfig["home"][number];

const schemas = Object.fromEntries((Object.keys(solutionProfiles) as Solution[])
    .map((solution) => [solution, configFor(solution)])) as Record<Solution, ReturnType<typeof configFor>>;

/** The solution comes from the shop on the server. It decides which filters and comparisons exist. */
export const storefrontConfig = (solution: Solution) => schemas[solution];
