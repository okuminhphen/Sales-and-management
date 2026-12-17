import { describe, expect, it } from "vitest";

import { normalizeCategoryPayload } from "../../../src/pages/CategoryPage/Category";

describe("category payload", () => {
  it("preserves the existing contract while trimming controlled form values", () => {
    expect(normalizeCategoryPayload({ name: " Áo nữ ", description: " Mùa hè " })).toEqual({ name: "Áo nữ", description: "Mùa hè" });
  });
});
