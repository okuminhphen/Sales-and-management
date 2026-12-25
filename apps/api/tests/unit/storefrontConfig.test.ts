import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { solutionProfiles, type Solution } from "../../src/modules/catalog/application/product-profiles.js";
import { draftConfig } from "../../src/modules/stores/application/studio.contract.js";
import { storefrontConfig } from "../../src/modules/stores/application/storefront-config.js";
import { presetConfig } from "../../src/modules/stores/application/storefront-presets.js";
import { issuePlaces } from "./support/issuePlaces.js";

type Block = Record<string, unknown> & { type: string };
type Case = { name: string; solution: Solution };
const fixture = JSON.parse(readFileSync(
    new URL("../../../../contracts/storefront-config.v2.json", import.meta.url), "utf8",
)) as {
    page: Record<string, unknown>;
    blocks: (Case & { block: Block })[];
    invalidBlocks: (Case & { block: Block; at: string })[];
    invalidPages: (Case & { patch?: Record<string, unknown>; remove?: string[]; at: string })[];
    upgrades: (Case & { from: unknown; to: unknown })[];
};
const solutions = Object.keys(solutionProfiles) as Solution[];
const check = (solution: Solution, page: unknown) => issuePlaces(storefrontConfig(solution).safeParse(page).error);
const withHome = (...home: unknown[]) => ({ ...fixture.page, home });

describe("shared storefront blocks", () => {
    it("has a good and a bad example of every block type", () => {
        const every = ["hero", "search", "categories", "products", "finder", "compare", "story", "pickup"].sort();
        expect([...new Set(fixture.blocks.map(({ block }) => block.type))].sort()).toEqual(every);
        expect([...new Set(fixture.invalidBlocks.map(({ block }) => block.type))].sort()).toEqual([...every, "html"].sort());
        // The list above is the contract. A type added to the schema has to be added here as well.
        const accepted = storefrontConfig("general").safeParse(withHome({ type: "?" })).error?.issues[0];
        expect([...(accepted as unknown as { options: string[] }).options].sort()).toEqual(every);
    });

    it.each(fixture.blocks)("accepts $name", ({ solution, block }) => {
        expect(check(solution, withHome(block))).toEqual([]);
        expect(storefrontConfig(solution).parse(withHome(block)).home).toEqual([block]);
    });

    it.each(fixture.invalidBlocks)("rejects $name at $at", ({ solution, block, at }) => {
        expect(check(solution, withHome(block))).toEqual([`home.0.${at}`]);
    });

    it("limits how much text and how many items a block holds", () => {
        const story = (length: number) => withHome({ type: "story", title: "Về shop", text: "a".repeat(length) });
        expect(check("general", story(600))).toEqual([]);
        expect(check("general", story(601))).toEqual(["home.0.text"]);
        const hero = (text: string, label: string) =>
            withHome({ type: "hero", style: "plain", title: "Shop", text, action: { label, to: "products" } });
        expect(check("general", hero("a".repeat(200), "b".repeat(40)))).toEqual([]);
        expect(check("general", hero("a".repeat(201), "b".repeat(41)))).toEqual(["home.0.text", "home.0.action.label"]);
        const ids = (length: number) => Array.from({ length }, (_, index) => String(index + 1));
        const picked = (count: number) => withHome({ type: "products", title: "Chọn", source: "picked", productIds: ids(count) });
        const groups = (count: number) => withHome({ type: "categories", title: "Nhóm", style: "tiles", categoryIds: ids(count) });
        expect(check("general", picked(12))).toEqual([]);
        expect(check("general", picked(13))).toEqual(["home.0.productIds"]);
        expect(check("general", groups(12))).toEqual([]);
        expect(check("general", groups(13))).toEqual(["home.0.categoryIds"]);
    });
});

describe("shared storefront pages", () => {
    it.each(fixture.invalidPages)("rejects $name at $at", ({ solution, patch, remove = [], at }) => {
        const page: Record<string, unknown> = { ...structuredClone(fixture.page), ...patch };
        for (const key of remove) delete page[key];
        expect(check(solution, page)).toEqual([at]);
    });

    it("holds one to eight blocks", () => {
        const stories = (length: number) => withHome(...Array.from({ length }, () => ({ type: "story", title: "Về shop", text: "Xin chào" })));
        expect(check("general", stories(8))).toEqual([]);
        expect(check("general", stories(9))).toEqual(["home"]);
    });

    it.each(["search", "pickup"])("holds one %s block", (type) => {
        expect(check("general", withHome({ type, title: "Một" }, { type, title: "Hai" }))).toEqual(["home.1"]);
    });
});

describe("ready-made arrangements and version 1 drafts", () => {
    const layouts = ["hero", "categories", "list"] as const;
    const palettes = ["rose", "blue", "cream", "green"] as const;

    it.each(solutions.flatMap((solution) => layouts.map((layout) => [solution, layout] as const)))(
        "turns a %s draft arranged as %s into a valid page with its headline and colour", (solution, layout) => {
            for (const palette of palettes) {
                const draft = draftConfig.parse({ schemaVersion: 1, headline: "Góc quen của bạn", layout, palette });
                const page = presetConfig(solution, draft);
                expect(check(solution, page)).toEqual([]);
                expect(page).toMatchObject({ schemaVersion: 2, palette, detail: { layout: layout === "list" ? "specsFirst" : "galleryFirst" } });
                expect(page.home[0]).toEqual({ type: "hero", style: layout === "hero" ? "photo" : "plain", title: "Góc quen của bạn" });
            }
        });

    it.each(solutions)("gives %s three arrangements that differ in more than colour", (solution) => {
        const paths = layouts.map((layout) =>
            presetConfig(solution, { layout, headline: "Shop", palette: "rose" }).home.slice(1).map(({ type }) => type).join(">"));
        expect(new Set(paths).size).toBe(3);
    });

    it.each(fixture.upgrades)("upgrades a $name", ({ solution, from, to }) => {
        expect(presetConfig(solution, draftConfig.parse(from))).toEqual(to);
    });

    it("hands out a fresh page every time", () => {
        const choice = { layout: "hero", headline: "Shop", palette: "rose" } as const;
        presetConfig("fashion", choice).listing.facets.push("brand");
        presetConfig("fashion", choice).home[1]!.title = "Đổi";
        expect(check("fashion", presetConfig("fashion", choice))).toEqual([]);
        expect(presetConfig("fashion", choice).home[1]!.title).not.toBe("Đổi");
    });

    it("keeps version 2 out of the version 1 draft route", () => {
        expect(draftConfig.safeParse(fixture.page).success).toBe(false);
    });
});
