import { z } from "zod";
import { plainText } from "../../../shared/contracts/plain-text.js";
import type { Solution } from "../../catalog/application/product-profiles.js";
import { storefrontConfig, type StorefrontConfig } from "../../stores/application/storefront-config.js";
import { entityId, industryCode } from "../../stores/application/studio.contract.js";

/** What the API and the AI service say to each other. Shared examples: contracts/store-builder.v1.json. */
export const contractVersion = 1;

const reachable = /[^\s@]+@[^\s@]+\.[a-z]{2,}|(?:\+84|\b84|\b0)(?:[\s.-]?\d){9}\b/giu;
/** Words of an owner for the model. Ways to reach a person are hidden before anything is kept or sent. */
const words = (max: number) => z.string().trim().min(1).max(max).transform((text) => text.replace(reachable, "[đã ẩn]"));
export const description = words(2000);
export const runInstruction = words(500);

/** The parts of a page an owner can lock and the assistant can change. */
export const pagePart = z.enum(["palette", "fontPair", "home", "listing", "detail"]);
export type PagePart = z.infer<typeof pagePart>;

export const intakeRequest = z.strictObject({ description });
const reason = plainText(2, 500);
export const intakeResult = z.discriminatedUnion("outcome", [
    z.strictObject({ outcome: z.literal("suggestion"), industryCode, name: plainText(2, 100).nullable(), reason }),
    z.strictObject({
        outcome: z.literal("question"), question: plainText(2, 200),
        choices: z.array(z.strictObject({ label: plainText(2, 60), industryCode })).min(2).max(4),
    }),
    z.strictObject({ outcome: z.literal("unsupported"), reason }),
]);
export type IntakeResult = z.infer<typeof intakeResult>;

const coded = z.array(z.strictObject({ code: z.string().min(1).max(40), label: z.string().min(1).max(100) })).max(40);
const named = z.array(z.strictObject({ id: entityId, name: z.string().min(1).max(191) })).max(40);
const about = {
    solution: industryCode, shopName: z.string().min(1).max(100),
    /** The page to start from. It was checked when it was saved. */
    page: z.custom<StorefrontConfig>((page) => typeof page === "object" && page !== null),
    fields: coded, kinds: coded, categories: named, products: named,
};
export const proposeRequest = z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("options"), description, hasPhotos: z.boolean().optional(), ...about }),
    z.strictObject({ kind: z.literal("refine"), instruction: runInstruction, locked: z.array(pagePart).max(5), ...about }),
]);
export type ProposeRequest = z.infer<typeof proposeRequest>;

const place = z.int().min(0).max(7);
const proposalOf = (solution: Solution) => {
    const page = storefrontConfig(solution);
    const { palette, fontPair, home, listing, detail } = page.shape;
    const block = home.element;
    const change = z.discriminatedUnion("do", [
        z.strictObject({ do: z.literal("palette"), palette }),
        z.strictObject({ do: z.literal("fontPair"), fontPair }),
        z.strictObject({ do: z.literal("listing"), layout: listing.shape.layout }),
        z.strictObject({ do: z.literal("facets"), facets: listing.shape.facets }),
        z.strictObject({ do: z.literal("detail"), layout: detail.shape.layout }),
        z.strictObject({ do: z.literal("add"), at: place, block }),
        z.strictObject({ do: z.literal("replace"), at: place, block }),
        z.strictObject({ do: z.literal("remove"), at: place }),
        z.strictObject({ do: z.literal("move"), from: place, to: place }),
    ]);
    const option = z.strictObject({ title: plainText(2, 100), reason, tradeoff: reason, recommended: z.boolean(), page });
    return z.discriminatedUnion("outcome", [
        z.strictObject({ outcome: z.literal("options"), options: z.array(option).length(3) }),
        z.strictObject({ outcome: z.literal("changes"), reason, changes: z.array(change).min(1).max(12) }),
        z.strictObject({ outcome: z.literal("question"), question: plainText(2, 200) }),
    ]);
};
export type PageChange = Extract<z.infer<ReturnType<typeof proposalOf>>, { outcome: "changes" }>["changes"][number];

const proposals = Object.fromEntries(industryCode.options.map((solution) => [solution, proposalOf(solution)])) as Record<Solution, ReturnType<typeof proposalOf>>;
/** The solution of the shop decides which blocks, filters and comparisons exist. */
export const proposalFor = (solution: Solution) => proposals[solution];

/** Every answer of the service carries what it cost, as far as the provider said. */
export const usage = z.strictObject({ model: z.string().max(100), inputTokens: z.int().min(0).nullable(), outputTokens: z.int().min(0).nullable() });
export type Usage = z.infer<typeof usage>;
