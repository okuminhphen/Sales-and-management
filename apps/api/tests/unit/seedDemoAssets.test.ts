import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { demoGoods } from "../../src/database/v2/demo-goods.js";

it("ships a distinct, self-contained SVG for every demo product", () => {
    expect(demoGoods).toHaveLength(12);
    const drawings = new Set<string>();
    for (const { slug } of demoGoods) {
        expect(slug).toMatch(/^[a-z0-9-]+$/);
        const svg = readFileSync(new URL(`../../../web/public/demo-goods/${slug}.svg`, import.meta.url), "utf8");
        expect(svg).toMatch(/^<svg\b[^>]*\bviewBox=/);
        expect(svg).toMatch(/<\/svg>\s*$/);
        expect(svg.replace('xmlns="http://www.w3.org/2000/svg"', "")).not.toMatch(
            /<\s*(?:script|foreignObject|image|use|style|animate|set)\b|<!|<\?|\bon\w+\s*=|href\s*=|https?:|\/\/|url\(\s*[^#]|@import/i);
        drawings.add(svg);
    }
    expect(drawings.size).toBe(12);
});
