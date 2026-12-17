import { readdirSync, readFileSync, statSync } from "node:fs";
import { relative, resolve } from "node:path";

import { describe, expect, it } from "vitest";

const webRoot = resolve(import.meta.dirname, "../../..");
const sourceRoot = resolve(webRoot, "src");

const collectSourceFiles = (directory: string): string[] =>
  readdirSync(directory).flatMap((entry) => {
    const path = resolve(directory, entry);
    if (statSync(path).isDirectory()) return collectSourceFiles(path);
    return /\.(ts|tsx)$/.test(path) ? [path] : [];
  });

describe("Radix dependency boundary", () => {
  it("pins the approved package to an exact version", () => {
    const packageJson = JSON.parse(
      readFileSync(resolve(webRoot, "package.json"), "utf8"),
    ) as { dependencies?: Record<string, string> };
    const version = packageJson.dependencies?.["@radix-ui/react-tooltip"];

    expect(version).toMatch(/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/);
  });

  it("allows direct Radix imports only inside the HappyShop UI adapter", () => {
    const violations = collectSourceFiles(sourceRoot)
      .filter((path) => /from ["']@radix-ui\//.test(readFileSync(path, "utf8")))
      .map((path) => relative(sourceRoot, path).replaceAll("\\", "/"))
      .filter((path) => !path.startsWith("components/ui/Tooltip/"));

    expect(violations).toEqual([]);
  });
});
