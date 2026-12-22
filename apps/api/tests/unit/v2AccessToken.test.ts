import { describe, expect, it } from "vitest";
import {
    signV2AccessToken,
    verifyV2AccessToken,
} from "../../src/security/v2-access-token.js";
import {
    canAccessCustomer,
    canAccessBranch,
    hasGlobalPermission,
    hasStorePermission,
    type V2AccessContext,
} from "../../src/modules/identity-access/application/access-context.js";

const customerContext: V2AccessContext = {
    accountId: "9007199254740993",
    storeId: "1",
    customerId: "9007199254740994",
    employeeId: null,
    grants: [{
        roleCode: "CUSTOMER",
        scope: { type: "global" },
        permissions: ["cart.manage.own", "order.read.own"],
    }],
};

describe("V2 access tokens and authorization helpers", () => {
    it("preserves BIGINT identities and scoped role claims without converting them to numbers", () => {
        const token = signV2AccessToken({
            version: 2,
            accountId: "9007199254740993",
            customerId: "9007199254740994",
            employeeId: null,
            roleGrants: [
                { roleCode: "CUSTOMER", scope: { type: "global" } },
                { roleCode: "BRANCH_MANAGER", scope: { type: "branch", branchId: "9007199254740995" } },
            ],
        });

        expect(verifyV2AccessToken(token)).toEqual({
            version: 2,
            accountId: "9007199254740993",
            customerId: "9007199254740994",
            employeeId: null,
            roleGrants: [
                { roleCode: "CUSTOMER", scope: { type: "global" } },
                { roleCode: "BRANCH_MANAGER", scope: { type: "branch", branchId: "9007199254740995" } },
            ],
        });
    });

    it("keeps the shop of an owner grant and rejects a repeated one", () => {
        const owner = (storeId: string) => ({ roleCode: "STORE_OWNER", scope: { type: "store" as const, storeId } });
        const claims = { version: 2 as const, accountId: "7", customerId: null, employeeId: null };
        const roleGrants = [owner("9007199254740995"), owner("9007199254740996")];
        expect(verifyV2AccessToken(signV2AccessToken({ ...claims, roleGrants }))).toEqual({ ...claims, roleGrants });
        expect(() => signV2AccessToken({ ...claims, roleGrants: [owner("1"), owner("1")] })).toThrow();
    });

    it("lets a shop-wide grant act only in the shop it was resolved for", () => {
        const permissions = ["order.manage.global", "order.manage.branch"];
        const context: V2AccessContext = { accountId: "7", storeId: "1", customerId: null, employeeId: null,
            grants: [{ roleCode: "STORE_OWNER", scope: { type: "store", storeId: "1" }, permissions }] };
        expect(hasStorePermission(context, "order.manage.global")).toBe(true);
        expect(hasGlobalPermission(context, "order.manage.global")).toBe(false);
        expect(canAccessBranch(context, "9", "order.manage.global")).toBe(true);
        expect(hasStorePermission({ ...context, storeId: "2" }, "order.manage.global")).toBe(false);
        expect(canAccessBranch({ ...context, storeId: "2" }, "9", "order.manage.global")).toBe(false);
    });

    it("rejects numeric identity claims before signing", () => {
        expect(() => signV2AccessToken({
            version: 2,
            accountId: 9007199254740993,
            customerId: null,
            employeeId: null,
            roleGrants: [{ roleCode: "CUSTOMER", scope: { type: "global" } }],
        } as never)).toThrow();
    });

    it("keeps CUSTOMER global ownership separate from branch authorization", () => {
        expect(canAccessCustomer(customerContext, "9007199254740994")).toBe(true);
        expect(canAccessCustomer(customerContext, "9007199254740995")).toBe(false);
        expect(canAccessBranch(customerContext, "9007199254740995", "order.read.branch")).toBe(false);
        expect(canAccessBranch({
            ...customerContext,
            grants: [{ roleCode: "CUSTOMER", scope: { type: "branch", branchId: "9007199254740995" },
                permissions: ["order.manage.branch"] }],
        }, "9007199254740995", "order.manage.branch")).toBe(false);
    });

    it("requires a global assignment for global administrative permissions", () => {
        const branchOnlyContext: V2AccessContext = {
            accountId: "9007199254740993",
            storeId: "1",
            customerId: null,
            employeeId: "9007199254740994",
            grants: [{
                roleCode: "BRANCH_MANAGER",
                scope: { type: "branch", branchId: "9007199254740995" },
                permissions: ["role.manage.global"],
            }],
        };

        expect(hasGlobalPermission(branchOnlyContext, "role.manage.global")).toBe(false);
        expect(hasGlobalPermission({
            ...branchOnlyContext,
            grants: [{ roleCode: "CUSTOMER", scope: { type: "global" },
                permissions: ["role.manage.global"] }],
        }, "role.manage.global")).toBe(false);
        expect(hasGlobalPermission({
            ...branchOnlyContext,
            grants: [{
                ...branchOnlyContext.grants[0]!,
                scope: { type: "global" },
            }],
        }, "role.manage.global")).toBe(true);
    });

    it("allows a branch-scoped grant only for its branch and matching permission", () => {
        const context: V2AccessContext = {
            accountId: "9007199254740993",
            storeId: "1",
            customerId: null,
            employeeId: "9007199254740994",
            grants: [{
                roleCode: "BRANCH_MANAGER",
                scope: { type: "branch", branchId: "9007199254740995" },
                permissions: ["order.read.branch"],
            }],
        };

        expect(canAccessBranch(context, "9007199254740995", "order.read.branch")).toBe(true);
        expect(canAccessBranch(context, "9007199254740996", "order.read.branch")).toBe(false);
        expect(canAccessBranch(context, "9007199254740995", "order.manage.branch")).toBe(false);
        expect(canAccessBranch({
            ...context,
            grants: [{
                ...context.grants[0]!,
                permissions: ["order.read.global"],
            }],
        }, "9007199254740995", "order.read.global")).toBe(false);
    });
});
