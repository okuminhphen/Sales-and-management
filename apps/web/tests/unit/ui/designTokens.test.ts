import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

// A browser drops a whole declaration that names an unknown token, so a page silently loses its padding.
it("defines every design token that a style uses", () => {
  const root = join(__dirname, "../../../src");
  const styles = readdirSync(root, { recursive: true, encoding: "utf8" }).filter((path) => /\.s?css$/.test(path));
  const text = styles.map((path) => readFileSync(join(root, path), "utf8")).join("\n");
  const defined = new Set([...text.matchAll(/(--hs-[a-z0-9-]+)\s*:/g)].map(([, name]) => name));
  const used = new Set([...text.matchAll(/var\((--hs-[a-z0-9-]+)/g)].map(([, name]) => name));
  expect(styles.length).toBeGreaterThan(20);
  expect([...used].filter((name) => !defined.has(name))).toEqual([]);
});
