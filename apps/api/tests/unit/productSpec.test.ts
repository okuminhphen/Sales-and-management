import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
    comparableKinds, filterFields, productProfiles, solutionProfiles, type ProductProfile, type Solution,
} from "../../src/modules/catalog/application/product-profiles.js";
import { productSchema } from "../../src/modules/catalog/application/product-spec.js";
import { issuePlaces as places } from "./support/issuePlaces.js";

type Sample = { name: string; category: string; product: Record<string, unknown> & { productKind: string } };
type Shop = {
    name: string; slug: string; solution: Solution;
    categories: { name: string; profile: ProductProfile }[]; products: Sample[];
};
type Invalid = {
    name: string; stage: "draft" | "sell"; profile: ProductProfile; base: string;
    patch?: Record<string, unknown>; remove?: string[]; at: string;
};
const fixture = JSON.parse(readFileSync(
    new URL("../../../../contracts/catalog-product.v1.json", import.meta.url), "utf8",
)) as { shops: Shop[]; drafts: { name: string; profile: ProductProfile; product: unknown }[]; invalid: Invalid[] };

const samples = fixture.shops.flatMap((shop) => shop.products.map((sample) => {
    const category = shop.categories.find(({ name }) => name === sample.category);
    if (!category) throw new Error(`${shop.name}: unknown category ${sample.category}`);
    return { shop, profile: category.profile, ...sample };
}));

function broken({ base, patch = {}, remove = [] }: Invalid): Record<string, unknown> {
    const sample = structuredClone(samples.find(({ name }) => name === base)!.product);
    const result: Record<string, unknown> = {
        ...sample, ...patch, attributes: { ...sample.attributes as object, ...patch.attributes as object },
    };
    for (const path of remove) {
        const keys = path.split(".");
        const last = keys.pop()!;
        delete keys.reduce<Record<string, unknown>>((node, key) => node[key] as Record<string, unknown>, result)[last];
    }
    return result;
}

describe("product kinds", () => {
    const kinds = Object.values(productProfiles).flatMap((kindsOf) => Object.keys(kindsOf));

    it("covers the 18 agreed kinds, each with a sample that can be sold", () => {
        expect(kinds).toHaveLength(18);
        expect(new Set(samples.map(({ product }) => product.productKind))).toEqual(new Set(kinds));
    });

    it("requires a sellable whole-dong result for both base prices and overrides", () => {
        const { profile, product } = samples[0]!;
        const schema = productSchema(profile, "sell");
        const variants = product.variants as Record<string, unknown>[];
        for (const [value, allowed] of [["0.4999", false], ["0.50", true], ["999999999999999.5000", false],
            ["999999999999999.4999", true]] as const) {
            expect(schema.safeParse({ ...product, basePrice: value }).success).toBe(allowed);
            expect(schema.safeParse({ ...product, variants: variants.map(v => ({ ...v, priceOverride: value })) }).success).toBe(allowed);
        }
    });

    it("keeps every kind within three choices", () => {
        for (const kindsOf of Object.values(productProfiles)) {
            for (const kind of Object.values(kindsOf)) {
                expect(kind.label).not.toBe("");
                expect(Object.keys(kind.axes).length).toBeGreaterThan(0);
                expect(Object.keys(kind.axes).length).toBeLessThanOrEqual(3);
            }
        }
    });

    it("lets only the general solution mix profiles", () => {
        expect(solutionProfiles).toEqual({
            fashion: ["fashion"], electronics: ["electronics"], furniture: ["furniture"],
            general: ["fashion", "electronics", "furniture", "general"],
        });
        expect(new Set(fixture.shops.map(({ solution }) => solution))).toEqual(new Set(Object.keys(solutionProfiles)));
        for (const { shop, profile } of samples) expect(solutionProfiles[shop.solution]).toContain(profile);
    });

    it("derives filters and comparisons from what a solution sells", () => {
        expect(filterFields("furniture")).toEqual(["room", "material", "widthCm", "finish", "color"]);
        expect(filterFields("fashion")).toEqual(["material", "size", "color", "shoeSize", "widthCm"]);
        expect(filterFields("electronics")).toEqual(["brand", "ramGb", "storageGb", "color", "caseMm"]);
        expect(filterFields("general")).toEqual(expect.arrayContaining(["shoeSize", "ramGb", "widthCm", "weightG"]));
        expect(filterFields("general")).not.toContain("style");
        expect(comparableKinds("electronics")).toEqual(["phone", "tablet", "laptop", "watch", "headphone"]);
        expect(comparableKinds("general")).toEqual(comparableKinds("electronics"));
        expect(comparableKinds("fashion")).toEqual([]);
    });

    it("says which goods the customer has to move, for every kind of furniture and nothing else", () => {
        for (const [profile, kindsOf] of Object.entries(productProfiles)) {
            for (const kind of Object.values(kindsOf)) expect(kind.selfTransport ?? false).toBe(profile === "furniture");
        }
    });
});

describe("shared product samples", () => {
    it.each(samples.map((sample) => [`${sample.shop.name}: ${sample.name}`, sample] as const))("sells %s", (_, sample) => {
        const result = productSchema(sample.profile, "sell").safeParse(sample.product);
        expect(places(result.error)).toEqual([]);
        expect(result.data).toEqual(sample.product);
        expect(productSchema(sample.profile, "draft").safeParse(sample.product).success).toBe(true);
    });

    it("reuses a SKU across shops and never inside one", () => {
        const skus = fixture.shops.map((shop) => shop.products.flatMap(({ product }) =>
            (product.variants as { sku: string }[]).map(({ sku }) => sku.toLowerCase())));
        for (const own of skus) expect(new Set(own).size).toBe(own.length);
        expect(new Set(skus.flat()).size).toBeLessThan(skus.flat().length);
    });

    it.each(fixture.drafts)("keeps a draft of $name, but does not sell it", ({ profile, product }) => {
        expect(places(productSchema(profile, "draft").safeParse(product).error)).toEqual([]);
        expect(productSchema(profile, "sell").safeParse(product).success).toBe(false);
    });

    it.each(fixture.invalid)("rejects $name at $at", (entry) => {
        const input = broken(entry);
        expect(places(productSchema(entry.profile, entry.stage).safeParse(input).error)).toEqual([entry.at]);
        // What only blocks selling must still be savable as a draft.
        if (entry.stage === "sell") {
            expect(places(productSchema(entry.profile, "draft").safeParse(input).error)).toEqual([]);
        }
    });
});

describe("product limits", () => {
    const lamp = (count: number) => ({
        productKind: "other", basePrice: "1000", attributes: {},
        options: [{ axis: "style", values: Array.from({ length: count }, (_, index) => `Kiểu ${index}`) }],
        variants: Array.from({ length: count }, (_, index) => ({ sku: `DEN-${index}`, choices: { style: `Kiểu ${index}` } })),
    });

    it("stops at 100 SKUs", () => {
        expect(productSchema("general", "sell").safeParse(lamp(100)).success).toBe(true);
        expect(places(productSchema("general", "sell").safeParse(lamp(101)).error)).toContain("variants");
    });

    it("trims text and matches a choice whatever its case", () => {
        const parsed = productSchema("fashion", "sell").parse({
            productKind: "fashion_accessory", basePrice: "350000", attributes: {},
            options: [{ axis: "color", values: ["  Kem   vani "] }],
            variants: [{ sku: " KHAN-1 ", choices: { color: "kem vani" } }],
        });
        expect(parsed.options).toEqual([{ axis: "color", values: ["Kem vani"] }]);
        expect(parsed.variants).toEqual([{ sku: "KHAN-1", choices: { color: "Kem vani" } }]);
    });

    it("reports every wrong field of a form at once", () => {
        const result = productSchema("furniture", "sell").safeParse({
            productKind: "sofa", attributes: { room: "living_room", material: "fabric", widthCm: -1, depthCm: 85 },
            options: [], variants: [],
        });
        expect(places(result.error).sort()).toEqual(["attributes.heightCm", "attributes.widthCm", "basePrice", "variants"]);
    });
});
