import { Sequelize, ValidationError } from "sequelize";
import { describe, expect, it } from "vitest";
import { createSalesV2Persistence } from "../../src/database/v2/models.js";

const { models } = createSalesV2Persistence(new Sequelize({ dialect: "postgres", logging: false }));
// A platform-wide grant has no shop, so only the database can tell whether a missing shop is a mistake there.
const shopModels = models.names().filter((name) => name !== "AccountRole" && "storeId" in models.get(name).getAttributes());

describe("Database V2 shop scope of models", () => {
    it("covers every table that belongs to one shop", () => {
        expect(shopModels.length).toBeGreaterThanOrEqual(42);
    });

    it.each(shopModels)("refuses to save a %s that names no shop", async (name) => {
        const missing = async (values: Record<string, string>) => models.get(name).build(values).validate().then(() => [],
            (error: ValidationError) => error.errors.map((item) => item.path));
        expect(await missing({})).toContain("storeId");
        expect(await missing({ storeId: "7" })).not.toContain("storeId");
    });

    // PostgreSQL finds a row by shop and id. The id stays first here, because Sequelize joins on the first key column.
    it.each(shopModels)("identifies a saved %s by its shop as well", (name) => {
        const keys = models.get(name).primaryKeyAttributes;
        expect(keys).toContain("storeId");
        expect(models.get(name).primaryKeyAttribute).not.toBe("storeId");
        const saved = models.get(name).build(Object.fromEntries(keys.map((key) => [key, key === "storeId" ? "7" : "9"])), { isNewRecord: false });
        expect(saved.where()).toMatchObject({ store_id: "7" });
        expect(Object.values(saved.where())).toHaveLength(keys.length);
    });

    it("gives the revisions, assets and commands of a shop the same key", () => {
        for (const name of ["StorefrontRevision", "StoreCommand", "StoreAsset"]) expect(models.get(name).primaryKeyAttributes).toEqual(["id", "store_id"]);
    });

    it("identifies a visit counter only by shop, day and step", () => {
        expect(models.get("ShopVisit").primaryKeyAttributes).toEqual(["store_id", "day", "step"]);
    });
});
