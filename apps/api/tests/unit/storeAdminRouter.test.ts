import { Router } from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import type { V2AccessContext } from "../../src/modules/identity-access/application/access-context.js";
import { createV2AuthMiddleware } from "../../src/modules/identity-access/interfaces/http/v2-auth.middleware.js";
import type { ManagedShop } from "../../src/modules/stores/application/open-shop.js";
import { createStoreAdminRouter } from "../../src/modules/stores/interfaces/http/store-admin.routes.js";
import { serializeEntityId } from "../../src/shared/contracts/database-scalars.js";

const accountId = serializeEntityId("9");
const context = (grant: Partial<V2AccessContext["grants"][number]> = {}, rest: Partial<V2AccessContext> = {}): V2AccessContext => ({
    accountId, storeId: "7", customerId: null, employeeId: null,
    grants: [{ roleCode: "STORE_OWNER", scope: { type: "store", storeId: "7" }, permissions: [], ...grant }], ...rest });
const customer = context({ roleCode: "CUSTOMER", scope: { type: "global" } }, { customerId: "3" });
const manager = { roleCode: "BRANCH_MANAGER", scope: { type: "branch", branchId: "5" } } as const;
const refused = { error: { code: "UNAUTHENTICATED", message: "Authentication required" } };

const setup = (found: V2AccessContext | null | Error, shop: ManagedShop | null | Error = { storeId: "7", slug: "may-wear", name: "Mây", open: false }) => {
    const reached = vi.fn();
    const findActiveByAccountId = vi.fn(async () => { if (found instanceof Error) throw found; return found; });
    const find = vi.fn(async () => { if (shop instanceof Error) throw shop; return shop; });
    const auth = createV2AuthMiddleware({ accessContexts: { findActiveByAccountId },
        verifyToken: () => ({ version: 2, accountId, customerId: null, employeeId: null, roleGrants: [] }) });
    const api = Router();
    api.get("/private", auth, (_request, response) => { response.json({ ok: true }); });
    api.use((incoming, response) => { reached(incoming.storeScope); response.json({ ok: true }); });
    return { app: createApp({ apiRouter: createStoreAdminRouter({ auth, find, api }) }), reached, find, findActiveByAccountId };
};
const at = (path: string) => `/api/v1/stores/7${path}`;
const token = ["Authorization", "Bearer token"] as const;

describe("Back-office addresses", () => {
    it.each(["get", "post", "put", "patch", "delete"] as const)("lets no %s request in without a session", async (method) => {
        const { app, reached, find } = setup(context());
        for (const path of ["", "/", "/product/read", "/login", "/register", "/admin", "/admin/login/x", "/vnpay/ipn", "/not-a-route"]) {
            expect((await request(app)[method](at(path)).expect(401)).body).toEqual(refused);
        }
        expect(reached).not.toHaveBeenCalled();
        expect(find).not.toHaveBeenCalled();
    });

    it("opens only the sign-in itself to everyone, for the shop in the address", async () => {
        const { app, reached } = setup(null);
        await request(app).post(at("/admin/login")).send({}).expect(200);
        expect(reached).toHaveBeenCalledExactlyOnceWith({ storeId: "7" });
        await request(app).get(at("/admin/login")).expect(401);
        expect(reached).toHaveBeenCalledOnce();
    });

    it.each([
        ["no role in this shop", null], ["only a customer profile", customer],
        ["a role but no active employee", context(manager)],
    ])("answers an account with %s like a visitor", async (_name, found) => {
        const { app, reached, find } = setup(found);
        for (const path of ["", "/product/read"]) {
            expect((await request(app).get(at(path)).set(...token).expect(401)).body).toEqual(refused);
        }
        expect(reached).not.toHaveBeenCalled();
        expect(find).not.toHaveBeenCalled();
    });

    it.each([["the owner", context()], ["an employee", context(manager, { employeeId: "4" })]])("lets %s work in the shop", async (_name, found) => {
        const { app, reached, findActiveByAccountId } = setup(found);
        const reply = await request(app).get(at("/product/read")).set(...token).expect(200);
        expect(reply.headers["cache-control"]).toBe("private, no-store");
        expect(reached).toHaveBeenCalledExactlyOnceWith({ storeId: "7" });
        expect(findActiveByAccountId).toHaveBeenCalledExactlyOnceWith("9", "7");
        expect((await request(app).get(at("")).set(...token).expect(200)).body)
            .toEqual({ data: { storeId: "7", slug: "may-wear", name: "Mây", open: false } });
    });

    it("resolves the rights once for each request", async () => {
        const { app, findActiveByAccountId } = setup(context());
        for (const calls of [1, 2]) {
            await request(app).get(at("/private")).set(...token).expect(200);
            expect(findActiveByAccountId).toHaveBeenCalledTimes(calls);
        }
    });

    it("refuses a malformed number without asking the database", async () => {
        const { app, reached, findActiveByAccountId } = setup(context());
        for (const id of ["0", "07", "-1", "7a", "7.0", "%207", "9223372036854775808", "may-wear"]) {
            const { body } = await request(app).get(`/api/v1/stores/${id}/product/read`).set(...token).expect(404);
            expect(body).toEqual({ error: { code: "STORE_NOT_FOUND", message: "Store not found" } });
        }
        expect(findActiveByAccountId).not.toHaveBeenCalled();
        expect(reached).not.toHaveBeenCalled();
    });

    it("answers 503 when it cannot read the rights or the shop", async () => {
        const rights = setup(new Error("database details"));
        await request(rights.app).get(at("/product/read")).set(...token).expect(503);
        expect(rights.reached).not.toHaveBeenCalled();
        const { app } = setup(context(), new Error("database details"));
        expect((await request(app).get(at("")).set(...token).expect(503)).body)
            .toEqual({ error: { code: "STORE_UNAVAILABLE", message: "Store temporarily unavailable" } });
    });
});
