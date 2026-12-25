import { Router } from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import type { ManagedShop, ShopPageReader } from "../../src/modules/stores/application/open-shop.js";
import { createShopRouter } from "../../src/modules/stores/interfaces/http/shop.routes.js";

const setup = (find: (slug: string) => Promise<ManagedShop | null>, page: ShopPageReader = async () => null) => {
    const api = Router();
    const reached = vi.fn();
    api.use((incoming, response, next) => {
        if (incoming.path === "/nothing") return next();
        reached(incoming.storeScope);
        response.json({ ok: true, shopClosed: incoming.shopClosed });
    });
    return { app: createApp({ apiRouter: createShopRouter(find, page, api) }), reached };
};

describe("Shop addresses", () => {
    it("hands the found shop to the routes below and never the name the client sent", async () => {
        const { app, reached } = setup(async (slug) => ({ storeId: "7", slug, name: "Mây", open: true }));
        await request(app).get("/api/v1/shops/may-wear/thing").expect(200);
        expect(reached).toHaveBeenCalledExactlyOnceWith({ storeId: "7" });
        await request(app).get("/api/v1/shops/may-wear/nothing").expect(404)
            .expect({ error: { code: "NOT_FOUND", message: "Route not found" } });
    });

    it("refuses a malformed name without asking the database", async () => {
        const find = vi.fn(async () => null);
        const { app, reached } = setup(find);
        for (const slug of ["A", "a--b", "-a", "a_b", "a%00", "a".repeat(49)]) {
            await request(app).get(`/api/v1/shops/${slug}/thing`).expect(404);
        }
        expect(find).not.toHaveBeenCalled();
        expect(reached).not.toHaveBeenCalled();
    });

    it("answers 503 when it cannot tell whether the shop is open", async () => {
        const { app, reached } = setup(async () => { throw new Error("database details"); });
        for (const path of ["", "/thing"]) {
            const { body } = await request(app).get(`/api/v1/shops/may-wear${path}`).expect(503);
            expect(body).toEqual({ error: { code: "STORE_UNAVAILABLE", message: "Store temporarily unavailable" } });
        }
        expect(reached).not.toHaveBeenCalled();
    });

    it("answers 503 when only the page cannot be read, and still serves the shop", async () => {
        const { app } = setup(async (slug) => ({ storeId: "7", slug, name: "Mây", open: true }), async () => { throw new Error("database details"); });
        const { body } = await request(app).get("/api/v1/shops/may-wear").expect(503);
        expect(body.error.code).toBe("STORE_UNAVAILABLE");
        await request(app).get("/api/v1/shops/may-wear/thing").expect(200);
    });

    it("lets customers of a closed shop sign in and read their orders, and nothing else", async () => {
        const readPage = vi.fn(async () => null);
        const { app, reached } = setup(async (slug) => ({ storeId: "7", slug, name: "Mây", open: false }), readPage);
        const at = (path: string) => `/api/v1/shops/may-wear${path}`;
        expect((await request(app).get(at("")).expect(200)).body).toEqual({ data: { storeId: "7", slug: "may-wear", name: "Mây", open: false, page: null } });
        expect(readPage).not.toHaveBeenCalled();
        for (const path of ["/profile", "/user/3", "/order/read/3", "/order/12", "/order/12/payment-status", "/branch/pickup/read", "/notifications/my"]) {
            await request(app).get(at(path)).expect(200);
        }
        for (const path of ["/login", "/logout", "/orders"]) expect((await request(app).post(at(path)).expect(200)).body.shopClosed).toBe(true);
        reached.mockClear();
        for (const [method, path] of [["get", "/catalog/products"], ["get", "/cart/read/3"], ["put", "/cart/items/9"], ["post", "/checkout/quotes"], ["post", "/orders/12/cancel"],
            ["post", "/create-payment-url"], ["post", "/register"], ["post", "/admin/login"], ["get", "/orders"], ["get", "/reports/sales"], ["get", "/voucher/read"], ["get", "/order/12/other"], ["get", "/LOGIN"]] as const) {
            expect((await request(app)[method](at(path)).expect(404)).body.error.code).toBe("STORE_CLOSED");
        }
        expect(reached).not.toHaveBeenCalled();
    });
});
