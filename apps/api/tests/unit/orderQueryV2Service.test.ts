import { describe, expect, it } from "vitest";
import { OrderQueryV2Service, shopOrdersQuery, type OrderQueryV2Repository } from "../../src/modules/commerce/application/order-query-v2.service.js";
import type { V2AccessContext } from "../../src/modules/identity-access/application/access-context.js";

const customer: V2AccessContext = {
    accountId: "1", storeId: "1", customerId: "10", employeeId: null,
    grants: [{ roleCode: "CUSTOMER", scope: { type: "global" }, permissions: ["order.read.own", "order.read.global"] }],
};
const staff: V2AccessContext = {
    accountId: "2", storeId: "1", customerId: null, employeeId: "5",
    grants: [{ roleCode: "BRANCH_MANAGER", scope: { type: "branch", branchId: "20" }, permissions: ["order.read.branch"] }],
};

describe("V2 order query authorization", () => {
    const scopes: unknown[] = [];
    const repository: OrderQueryV2Repository = {
        list: async (_shop, scope, page, limit) => {
            scopes.push(scope);
            return { orders: [], page, limit, totalItems: 0 };
        },
        search: async (_shop, branchIds, { page, limit }) => {
            scopes.push(branchIds);
            return { orders: [], page, limit, totalItems: 0, needs: { refund: 0, exception: 0, payment: 0, overdue: 0, confirm: 0, prepare: 0 } };
        },
        detail: async (_shop, _id, scope) => {
            scopes.push(scope);
            return null;
        },
    };
    const service = new OrderQueryV2Service({ repository });
    const listShop = (context: V2AccessContext, branchId?: string) => service.listShop(context, shopOrdersQuery.parse({ branchId }));
    const forbidden = { status: 403, code: "FORBIDDEN" };

    it("allows a registered CUSTOMER without role permission seed to read only its own orders", async () => {
        scopes.length = 0;
        const registered = { ...customer, grants: [{ roleCode: "CUSTOMER", scope: { type: "global" as const }, permissions: [] }] };
        expect((await service.listOwn(registered, 1, 20)).kind).toBe("orders");
        expect((await service.detail(registered, "11")).kind).toBe("order_not_found");
        expect(scopes).toEqual([{ customerId: "10", branchIds: [] }, { customerId: "10", branchIds: [] }]);
        await expect(listShop(registered)).rejects.toMatchObject(forbidden);
        await expect(listShop(registered, "20")).rejects.toMatchObject(forbidden);
        expect((await service.listOwn({ ...registered, grants: [] }, 1, 20)).kind).toBe("forbidden");
    });

    it("scopes customer reads to the DB-derived customer ID despite a GLOBAL customer grant", async () => {
        scopes.length = 0;
        expect((await service.listOwn(customer, 1, 20)).kind).toBe("orders");
        expect(scopes).toEqual([{ customerId: "10", branchIds: [] }]);
        await expect(listShop(customer)).rejects.toMatchObject(forbidden);
        expect(await service.detail(customer, "11")).toEqual({ kind: "order_not_found" });
        expect(scopes.at(-1)).toEqual({ customerId: "10", branchIds: [] });
    });

    it("limits staff to its currently granted branch and rejects unsafe IDs", async () => {
        scopes.length = 0;
        await listShop(staff, "20");
        await listShop(staff);
        expect(scopes).toEqual([["20"], ["20"]]);
        await expect(listShop(staff, "21")).rejects.toMatchObject(forbidden);
        expect((await service.detail(staff, 9007199254740993)).kind).toBe("invalid_order");
    });

    it("allows only an internal global order grant to request the global scope", async () => {
        scopes.length = 0;
        const admin: V2AccessContext = {
            accountId: "3", storeId: "1", customerId: null, employeeId: null,
            grants: [{ roleCode: "SUPER_ADMIN", scope: { type: "global" }, permissions: ["order.read.global"] }],
        };
        await listShop(admin);
        expect(scopes).toEqual([null]);
        expect((await service.detail(admin, "11")).kind).toBe("order_not_found");
        expect(scopes.at(-1)).toEqual({ customerId: null, branchIds: null });
    });
});
