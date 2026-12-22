import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { ProductAvailabilityV2Service } from "../../src/modules/inventory-transfer/application/product-availability-v2.service.js";
import { SequelizeProductAvailabilityV2Repository } from "../../src/modules/inventory-transfer/persistence/product-availability-v2.repository.js";
import { createProductAvailabilityV2Router } from "../../src/modules/inventory-transfer/interfaces/http/product-availability-v2.routes.js";
import type { V2Persistence } from "../../src/database/v2/persistence.js";
import { serializeEntityId } from "../../src/shared/contracts/database-scalars.js";

const shop = { storeId: "1" };
const store = async () => shop;

describe("public product availability", () => {
  it("validates IDs before accessing storage and maps missing products and failures", async () => {
    const list = vi.fn().mockResolvedValue(null);
    const service = new ProductAvailabilityV2Service({ list });
    expect(await service.get(shop, "0")).toEqual({ kind: "invalid_product_id" });
    expect(list).not.toHaveBeenCalled();
    expect(await service.get(shop, "7")).toEqual({ kind: "product_not_found" });
    list.mockRejectedValueOnce(new Error("database detail"));
    expect(await service.get(shop, "7")).toEqual({ kind: "availability_unavailable" });
  });

  it("returns only public variant IDs and available quantities without requiring login", async () => {
    const service = new ProductAvailabilityV2Service({ list: async () => [{ variantId: serializeEntityId("9007199254740993"), available: 3 }] });
    const app = express().use(createProductAvailabilityV2Router(service, store));
    const response = await request(app).get("/product/7/availability").expect(200);
    expect(response.body).toEqual({ EC: 0, EM: "Get product availability successfully", DT: [{ variantId: "9007199254740993", available: 3 }] });
    await request(app).get("/product/0/availability").expect(400);
    await request(app).get("/product/9223372036854775808/availability").expect(400);
  });

  it("keeps missing products distinct from unavailable inventory and never leaks database errors", async () => {
    const list = vi.fn().mockResolvedValue(null);
    const app = express().use(createProductAvailabilityV2Router(new ProductAvailabilityV2Service({ list }), store));
    await request(app).get("/product/7/availability").expect(404);
    list.mockRejectedValueOnce(new Error("secret database detail"));
    const response = await request(app).get("/product/7/availability").expect(503);
    expect(JSON.stringify(response.body)).not.toContain("secret");
  });

  it("fails closed when the shop cannot be resolved", async () => {
    const list = vi.fn();
    const app = express().use(createProductAvailabilityV2Router(new ProductAvailabilityV2Service({ list }),
      async () => { throw new Error("secret database detail"); }));
    const response = await request(app).get("/product/7/availability").expect(503);
    expect(JSON.stringify(response.body)).not.toContain("secret");
    expect(list).not.toHaveBeenCalled();
  });

  it("preserves exact IDs, zero-stock variants and products without variants", async () => {
    const query = vi.fn().mockResolvedValue([{ productId: "7", variantId: "9007199254740993", available: "3" }, { productId: "7", variantId: "22", available: "0" }]);
    const repository = new SequelizeProductAvailabilityV2Repository({ sequelize: { query } } as unknown as V2Persistence);
    expect(await repository.list(shop, serializeEntityId("7"))).toEqual([{ variantId: "9007199254740993", available: 3 }, { variantId: "22", available: 0 }]);
    query.mockResolvedValueOnce([{ productId: "7", variantId: null, available: "0" }]);
    expect(await repository.list(shop, serializeEntityId("7"))).toEqual([]);
    query.mockResolvedValueOnce([]);
    expect(await repository.list(shop, serializeEntityId("7"))).toBeNull();
    query.mockResolvedValueOnce([{ productId: "7", variantId: "21", available: "9007199254740993" }]);
    await expect(repository.list(shop, serializeEntityId("7"))).rejects.toThrow();
  });
});
