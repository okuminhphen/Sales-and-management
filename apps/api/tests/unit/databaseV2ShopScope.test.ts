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
});
