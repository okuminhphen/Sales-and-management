import { describe, expect, it } from "vitest";
import { createShop, editDraft, entityId, commandKey } from "../../src/modules/stores/application/studio.contract.js";

const shop = { name: "Góc Phố", slug: "goc-pho", industryCode: "general" };
const config = { schemaVersion: 1, headline: "Góc Phố", layout: "hero", palette: "cream" };
describe("Store Studio HTTP inputs", () => {
    it.each(["fashion", "electronics", "furniture", "general"])("accepts %s and normalizes the slug", (industryCode) => {
        expect(createShop.parse({ ...shop, industryCode, slug: " GOC-PHO " })).toEqual({ ...shop, industryCode });
    });
    it.each([{ ownerAccountId: "1" }, { slug: "admin" }, { slug: "HappyShop" }, { slug: "foo--bar" },
        { name: "<script>" }, { industryCode: "other" }])("rejects invalid store fields %o", (fields) => {
        expect(createShop.safeParse({ ...shop, ...fields }).success).toBe(false);
    });
    it("preserves bigint precision and only accepts allowlisted layouts", () => {
        expect(entityId.parse("9223372036854775807")).toBe("9223372036854775807");
        expect(entityId.safeParse("9223372036854775808").success).toBe(false);
        expect(commandKey.safeParse("bad key").success).toBe(false);
        for (const layout of ["hero", "categories", "list"]) {
            expect(editDraft.safeParse({ expectedVersion: "1", config: { ...config, layout } }).success).toBe(true);
        }
        for (const fields of [{ html: "<p>" }, { layout: "raw" }, { palette: "url()" }, { price: 0 }, { schemaVersion: 2 }]) {
            expect(editDraft.safeParse({ expectedVersion: "1", config: { ...config, ...fields } }).success).toBe(false);
        }
    });
});
