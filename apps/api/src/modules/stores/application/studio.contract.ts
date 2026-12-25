import { z } from "zod";
import { plainText } from "../../../shared/contracts/plain-text.js";

export const industryCode = z.enum(["fashion", "electronics", "furniture", "general"]);
export const entityId = z.string().regex(/^[1-9]\d{0,18}$/).refine(
    (id) => /^[1-9]\d{0,18}$/.test(id) && BigInt(id) <= 9_223_372_036_854_775_807n,
);
export const commandKey = z.string().regex(/^[A-Za-z0-9._:-]{1,120}$/);
const caption = plainText(2, 100);
const reserved = new Set(["admin", "api", "platform", "support", "happyshop"]);
export const createShop = z.strictObject({
    name: caption,
    industryCode,
    slug: z.string().trim().toLowerCase().min(3).max(48)
        .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).refine((s) => !reserved.has(s)),
});
/** Version 1 of a page. It is only read: every page saved now is version 2, see storefront-config.ts. */
export const draftConfig = z.strictObject({
    schemaVersion: z.literal(1),
    palette: z.enum(["rose", "blue", "cream", "green"]),
    layout: z.enum(["hero", "categories", "list"]),
    headline: caption,
});
/** The page itself is checked against the solution of the shop, which only the server knows. */
export const editDraft = z.strictObject({ expectedVersion: entityId, config: z.unknown() });
export const chooseRevision = z.strictObject({ expectedVersion: entityId, revisionId: entityId });
export const closeShop = z.strictObject({ expectedVersion: entityId });
export const changeStatus = z.strictObject({ reason: z.enum(["policy", "fraud", "payment", "owner_request"]) });
export const industryManifest = z.strictObject({
    label: caption, categories: z.array(z.strictObject({ name: caption, profile: industryCode })).min(1).max(20),
});
export type NewShop = z.infer<typeof createShop>;
export type DraftEdit = z.infer<typeof editDraft>;
export type RevisionChoice = z.infer<typeof chooseRevision>;
export type StatusChange = z.infer<typeof changeStatus>;
