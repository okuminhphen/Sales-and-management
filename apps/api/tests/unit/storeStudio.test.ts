import { describe, expect, it } from "vitest";
import { changeStatus, chooseRevision, commandKey, createShop, editDraft, entityId } from "../../src/modules/stores/application/studio.contract.js";

const shop = { name: "Góc Phố", slug: "goc-pho", industryCode: "general" };
describe("Store Studio HTTP inputs", () => {
    it.each(["fashion", "electronics", "furniture", "general"])("accepts %s and normalizes the slug", (industryCode) => {
        expect(createShop.parse({ ...shop, industryCode, slug: " GOC-PHO " })).toEqual({ ...shop, industryCode });
    });
    it.each([{ ownerAccountId: "1" }, { slug: "admin" }, { slug: "HappyShop" }, { slug: "foo--bar" },
        { name: "<script>" }, { industryCode: "other" }])("rejects invalid store fields %o", (fields) => {
        expect(createShop.safeParse({ ...shop, ...fields }).success).toBe(false);
    });
    it("preserves bigint precision and refuses fields it does not know", () => {
        expect(entityId.parse("9223372036854775807")).toBe("9223372036854775807");
        expect(entityId.safeParse("9223372036854775808").success).toBe(false);
        expect(commandKey.safeParse("bad key").success).toBe(false);
        // Every page is read again in version 2 by the repository, which knows the solution of the shop.
        expect(editDraft.safeParse({ expectedVersion: "1", config: {} }).success).toBe(true);
        for (const fields of [{ expectedVersion: 1 }, { expectedVersion: "0" }, { storeId: "2" }]) {
            expect(editDraft.safeParse({ expectedVersion: "1", config: {}, ...fields }).success).toBe(false);
        }
    });
    it("names one saved page to publish and one listed reason to stop a shop", () => {
        expect(chooseRevision.safeParse({ expectedVersion: "3", revisionId: "12" }).success).toBe(true);
        for (const body of [{ expectedVersion: "3" }, { revisionId: "12" }, { expectedVersion: "3", revisionId: "12", live: true }]) {
            expect(chooseRevision.safeParse(body).success).toBe(false);
        }
        expect(changeStatus.safeParse({ reason: "fraud" }).success).toBe(true);
        for (const reason of [undefined, "", "vì thế"]) expect(changeStatus.safeParse({ reason }).success).toBe(false);
    });
});
