import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { CartMutationV2Service } from "../../src/modules/commerce/application/cart-mutation-v2.service.js";
import { CartQueryV2Service } from "../../src/modules/commerce/application/cart-query-v2.service.js";
import { createCartV2Router } from "../../src/modules/commerce/interfaces/http/cart-v2.routes.js";
import { createV2AuthMiddleware } from "../../src/modules/identity-access/interfaces/http/v2-auth.middleware.js";
import type { V2AccessContext } from "../../src/modules/identity-access/application/access-context.js";
import { serializeEntityId, serializeMoney } from "../../src/shared/contracts/database-scalars.js";

const context: V2AccessContext = { accountId: "1", storeId: "1", customerId: "3", employeeId: null, grants: [] };

const setup = () => {
    const calls: string[] = [];
    const query = new CartQueryV2Service({ repository: {
        listByCustomerId: async (_scope, customerId) => {
            calls.push(`read:${customerId}`);
            return { items: [{ id: serializeEntityId("11"), productId: serializeEntityId("7"),
                productVariantId: serializeEntityId("9"),
                productName: "Áo", choices: [{ code: "size", label: "Cỡ", value: "M" }], unitPrice: serializeMoney("1299000"), quantity: 2,
                catalogActive: true, images: [{ url: "https://example.com/ao.jpg" }] }],
                page: 1, limit: 20, totalItems: 1, totalPages: 1 };
        },
    } });
    const mutation = new CartMutationV2Service({ repository: {
        set: async (_scope, customerId, variantId, quantity, from) => {
            calls.push(`set:${customerId}:${variantId}:${from}>${quantity}`);
            if (variantId !== "9") return { kind: "variant_unavailable" };
            return from === 7 ? { kind: "cart_changed" } : { kind: "set", quantity };
        },
        remove: async (_scope, customerId, itemId) => {
            calls.push(`remove:${customerId}:${itemId}`);
            return { kind: "removed" };
        },
    } });
    const app = express();
    app.use(express.json());
    app.use("/api/v1", createCartV2Router({
        auth: createV2AuthMiddleware({
            accessContexts: { findActiveByAccountId: async () => context },
            verifyToken: () => ({ version: 2, accountId: serializeEntityId("1"),
                customerId: serializeEntityId("999"), employeeId: null,
                roleGrants: [{ roleCode: "SUPER_ADMIN", scope: { type: "global" } }] }),
        }),
        query,
        mutation,
    }));
    return { app, calls };
};

describe("Cart V2 HTTP compatibility", () => {
    it("reads only the authenticated customer's cart and says what was chosen", async () => {
        const { app, calls } = setup();
        await request(app).get("/api/v1/cart/read/999").expect(401);
        const response = await request(app).get("/api/v1/cart/read/999")
            .set("Authorization", "Bearer token");
        expect(response.status).toBe(200);
        expect(response.body).toMatchObject({ EC: 0, DT: [{ id: "11", productId: "7", name: "Áo",
            price: "1299000.0000", choices: [{ code: "size", label: "Cỡ", value: "M" }], quantity: 2,
            images: [{ url: "https://example.com/ao.jpg" }] }] });
        expect(response.body.DT[0]).not.toHaveProperty("customerId");
        expect(calls).toEqual(["read:3"]);
    });

    const put = (app: express.Express, variantId: string, body: object) => request(app).put(`/api/v1/cart/items/${variantId}`)
        .set("Authorization", "Bearer token").send(body);

    it("sets and removes a line of the authenticated customer only", async () => {
        const { app, calls } = setup();
        expect((await put(app, "9", { quantity: 3, from: 1 }).expect(200)).body).toEqual({ data: { quantity: 3 } });
        await request(app).delete("/api/v1/cart/delete/11")
            .set("Authorization", "Bearer token").expect(200);
        expect(calls).toEqual(["set:3:9:1>3", "remove:3:11"]);
        await request(app).put("/api/v1/cart/items/9").send({ quantity: 3, from: 1 }).expect(401);
    });

    it("says when the cart is not the one the customer was looking at", async () => {
        const { app } = setup();
        expect((await put(app, "9", { quantity: 3, from: 7 }).expect(409)).body.error.code).toBe("CART_CHANGED");
    });

    it("no longer offers the two commands that count twice when sent twice", async () => {
        const { app, calls } = setup();
        await request(app).post("/api/v1/cart/add").set("Authorization", "Bearer token").send({ productVariantId: "9", quantity: 1 }).expect(404);
        await request(app).put("/api/v1/cart/update").set("Authorization", "Bearer token").send({ cartItemId: "11", quantity: 1 }).expect(404);
        expect(calls).toEqual([]);
    });

    it("rejects malformed IDs and quantity before looking up data", async () => {
        const { app, calls } = setup();
        for (const [variantId, body] of [["9", { quantity: 0, from: 0 }], ["9", { quantity: 1 }], ["9", { quantity: 1, from: -1 }],
            ["9", { quantity: 1, from: 0, userId: "999" }], ["9", { quantity: 2_147_483_648, from: 0 }], ["x", { quantity: 1, from: 0 }]] as const) {
            expect((await put(app, variantId, body).expect(400)).body.error.code).toBe("INVALID_INPUT");
        }
        await request(app).delete("/api/v1/cart/delete/900719925474099300000")
            .set("Authorization", "Bearer token").expect(400);
        expect(calls).toEqual([]);
    });

    it("says when a SKU is not on sale", async () => {
        const { app, calls } = setup();
        expect((await put(app, "8", { quantity: 1, from: 0 }).expect(404)).body.error.code).toBe("VARIANT_UNAVAILABLE");
        expect(calls).toEqual(["set:3:8:0>1"]);
    });
});
