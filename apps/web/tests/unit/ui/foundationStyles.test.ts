import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const readSource = (relativePath: string) =>
  readFileSync(new URL(relativePath, import.meta.url), "utf8");

describe("UI foundation style contract", () => {
  it("declares the required semantic token families", () => {
    const tokens = readSource("../../../src/styles/_tokens.scss");

    expect(tokens).toContain("--hs-color-canvas:");
    expect(tokens).toContain("--hs-font-display:");
    expect(tokens).toContain("--hs-space-4:");
    expect(tokens).toContain("--hs-radius-md:");
    expect(tokens).toContain("--hs-shadow-raised:");
    expect(tokens).toContain("--hs-breakpoint-lg:");
    expect(tokens).toContain("--hs-motion-duration-normal:");
    expect(tokens).toContain("--hs-z-overlay:");
  });

  it("loads the foundation after the legacy stylesheet", () => {
    const appSource = readSource("../../../src/App.tsx");
    const legacyIndex = appSource.indexOf('import "./index.css"');
    const foundationIndex = appSource.indexOf('import "./styles/index.scss"');

    expect(legacyIndex).toBeGreaterThanOrEqual(0);
    expect(foundationIndex).toBeGreaterThan(legacyIndex);
  });

  it("includes reduced-motion and focus-visible safeguards", () => {
    const globals = readSource("../../../src/styles/_globals.scss");

    expect(globals).toContain("prefers-reduced-motion: reduce");
    expect(globals).toContain(":focus-visible");
  });
});
