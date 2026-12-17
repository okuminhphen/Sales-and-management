import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(resolve(import.meta.dirname, "../../../src/routes/AppRoutes.tsx"), "utf8");

describe("commerce route boundary", () => {
  it("lazy-loads route screens behind a Suspense fallback", () => {
    expect(source).toContain("lazy(");
    expect(source).toContain("<Suspense");
    expect(source).toContain("FeedbackState");
  });

  it("keeps checkout and payment result inside the authenticated route group", () => {
    const privateGroup = source.slice(source.indexOf("<Route element={<PrivateRoutes />}>"));
    expect(privateGroup).toContain('path="/payment"');
    expect(privateGroup).toContain('path="/payment-status"');
  });
});
