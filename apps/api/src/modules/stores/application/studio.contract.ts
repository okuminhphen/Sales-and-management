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
export const draftConfig = z.strictObject({
    schemaVersion: z.literal(1),
    palette: z.enum(["rose", "blue", "cream", "green"]),
    layout: z.enum(["hero", "categories", "list"]),
    headline: caption,
});
export const editDraft = z.strictObject({ expectedVersion: entityId, config: draftConfig });
export const industryManifest = z.strictObject({
    label: caption, categories: z.array(z.strictObject({ name: caption, profile: industryCode })).min(1).max(20),
});
export type NewShop = z.infer<typeof createShop>;
export type DraftEdit = z.infer<typeof editDraft>;

export class StudioError extends Error {
    constructor(readonly status: 403 | 404 | 409, readonly code: string) { super(code); }
}
