import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { palettes } from "../../../src/services/storeStudio";

const read = (name: string) => readFileSync(join(__dirname, "../../../src/styles", name), "utf8");
const tokens = (text: string) => Object.fromEntries([...text.matchAll(/(--hs-color-[a-z-]+):\s*(#[0-9a-f]{6})/g)].map(([, name, value]) => [name, value]));
const base = tokens(read("_tokens.scss"));
const themes = read("_themes.scss");

const light = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((part) => part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (one: string, other: string) => {
  const [high, low] = [light(one), light(other)].sort((a, b) => b - a);
  return (high! + 0.05) / (low! + 0.05);
};

describe("the colours a shop can choose", () => {
  it.each([...Object.keys(palettes), "default", "dark", "light"])("reads well in %s", (palette) => {
    const attribute = palette === "dark" || palette === "light" ? "admin-theme" : "palette";
    const own = palette === "default" ? base : tokens(new RegExp(`data-${attribute}="${palette}"\\]\\s*{([^}]*)}`).exec(themes)?.[1] ?? "");
    expect(Object.keys(own).length).toBeGreaterThan(4);
    const color = { ...base, ...own } as Record<string, string>;
    const pairs = ["ink", "ink-muted", "brand", "brand-hover"].flatMap((text) => ["canvas", "canvas-subtle", "surface", "brand-subtle"].map((ground) => [text, ground] as const));
    const statuses = ["success", "warning", "danger", "info"].map((status) => [status, `${status}-subtle`] as const);
    for (const [text, ground] of [...pairs, ...statuses, ["on-brand", "brand"], ["on-brand", "brand-hover"], ["surface", "ink"]] as const) {
      expect(contrast(color[`--hs-color-${text}`]!, color[`--hs-color-${ground}`]!), `${text} on ${ground}`).toBeGreaterThanOrEqual(4.5);
    }
    // The focus ring only has to be seen.
    for (const ground of ["canvas", "surface"]) expect(contrast(color["--hs-color-focus"]!, color[`--hs-color-${ground}`]!)).toBeGreaterThanOrEqual(3);
  });
});
