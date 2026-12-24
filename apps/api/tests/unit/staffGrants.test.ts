import express, { type RequestHandler } from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { V2HttpAuditEntry } from "../../src/observability/v2-http-audit.js";
import { STAFF_ROLE_PERMISSIONS, STORE_OWNER_PERMISSIONS,
    type V2AccessContext } from "../../src/modules/identity-access/application/access-context.js";
import { EmployeeAssignmentV2Service, type EmployeeAssignmentV2Repository,
    type StaffAccess } from "../../src/modules/identity-access/application/employee-assignment-v2.service.js";
import type { EmployeeV2Service } from "../../src/modules/identity-access/application/employee-v2.service.js";
import { createEmployeeV2Router } from "../../src/modules/identity-access/interfaces/http/employee-v2.routes.js";

const owner: V2AccessContext = { accountId: "9", storeId: "7", customerId: null, employeeId: null,
    grants: [{ roleCode: "STORE_OWNER", scope: { type: "store", storeId: "7" }, permissions: STORE_OWNER_PERMISSIONS }] };
const manager: V2AccessContext = { ...owner, accountId: "10", employeeId: "3",
    grants: [{ roleCode: "BRANCH_MANAGER", scope: { type: "branch", branchId: "5" }, permissions: STAFF_ROLE_PERMISSIONS.BRANCH_MANAGER }] };
const sales = { roleCode: "SALES_STAFF", branchId: "5" };
const access: StaffAccess = { employeeId: "12", branchId: "5", accountId: "31", grants: [sales],
    roles: [{ code: "SALES_STAFF", name: "Nhân viên bán hàng", description: null }] } as unknown as StaffAccess;

describe("staff grants over HTTP", () => {
    let visitor: V2AccessContext;
    let entries: V2HttpAuditEntry[];
    const repository = { linkAccount: vi.fn(), transfer: vi.fn(), readGrants: vi.fn(), replaceGrants: vi.fn() };
    const auth: RequestHandler = (req, _response, next) => { Object.assign(req, { v2AccessContext: visitor }); next(); };
    const app = express().use(express.json()).use(createEmployeeV2Router({ auth, service: {} as EmployeeV2Service,
        assignments: new EmployeeAssignmentV2Service({ repository: repository as unknown as EmployeeAssignmentV2Repository }),
        audit: (entry) => entries.push(entry) }));
    const put = (body: unknown, id = "12") => request(app).put(`/staff/${id}/grants`).send(body as object);

    beforeEach(() => {
        visitor = owner; entries = [];
        for (const command of Object.values(repository)) command.mockReset();
        repository.readGrants.mockResolvedValue({ kind: "grants", access });
        repository.replaceGrants.mockResolvedValue({ kind: "grants", access });
    });

    it("reads and replaces the grants of one employee in the shop of the request", async () => {
        expect((await request(app).get("/staff/12/grants").expect(200)).body).toEqual(
            { EM: "Get staff grants successfully", EC: 0, DT: access });
        expect(repository.readGrants).toHaveBeenCalledWith(owner, "12");
        expect((await put({ grants: [sales] }).expect(200)).body).toMatchObject({ EC: 0, DT: access });
        expect(repository.replaceGrants).toHaveBeenLastCalledWith(owner, "12", sales, "9");
        await put({ grants: [] }).expect(200);
        expect(repository.replaceGrants).toHaveBeenLastCalledWith(owner, "12", null, "9");
        expect(entries.map(({ action, accountId, resourceId, outcome }) => ({ action, accountId, resourceId, outcome })))
            .toEqual(Array(2).fill({ action: "employee.replace_grants", accountId: "9", resourceId: "12", outcome: "succeeded" }));
    });

    it("lets nobody below the whole shop see or change grants", async () => {
        visitor = manager;
        await request(app).get("/staff/12/grants").expect(403);
        await put({ grants: [sales] }).expect(403);
        for (const command of Object.values(repository)) expect(command).not.toHaveBeenCalled();
        expect(entries).toEqual([expect.objectContaining({ accountId: "10", statusCode: 403, outcome: "rejected" })]);
    });

    it.each(["CUSTOMER", "SUPER_ADMIN", "STORE_OWNER", "CUSTOMER_SUPPORT", "KEEPER_2", "sales_staff", "toString", "", null])(
        "never grants the role %s", async (roleCode) => {
            await put({ grants: [{ ...sales, roleCode }] }).expect(400);
            expect(repository.replaceGrants).not.toHaveBeenCalled();
        });

    it.each([{}, { grants: null }, { grants: [sales, sales] }, { grants: [{ roleCode: "SALES_STAFF" }] }, { grants: [{ ...sales, branchId: "0" }] },
        { grants: [{ ...sales, storeId: "8" }] }, { grants: [sales], accountId: "1" }])("refuses the malformed body %j", async (body) => {
        await put(body).expect(400);
        expect(repository.replaceGrants).not.toHaveBeenCalled();
    });

    it.each([["employee_not_found", 404], ["employee_not_active", 409], ["account_not_linked", 409], ["account_not_active", 409],
        ["employee_branch_changed", 409], ["role_not_ready", 409]] as const)("answers %s with %i", async (kind, status) => {
        repository.replaceGrants.mockResolvedValue({ kind });
        const { body } = await put({ grants: [sales] }).expect(status);
        expect(body).toMatchObject({ DT: null });
        if (status === 409) expect(body.EM).toBe(kind);
    });

    it("says nothing about a database failure", async () => {
        repository.readGrants.mockRejectedValue(new Error("secret detail"));
        repository.replaceGrants.mockRejectedValue(new Error("secret detail"));
        for (const test of [request(app).get("/staff/12/grants"), put({ grants: [] })]) {
            expect(JSON.stringify((await test.expect(503)).body)).not.toContain("secret");
        }
    });

    it("links an account by email or by number, never by both", async () => {
        repository.linkAccount.mockResolvedValue({ kind: "account_not_active_or_not_found" });
        const link = (body: object) => request(app).put("/employee/12/account").send(body);
        await link({ email: "  An@Example.Test " }).expect(404);
        expect(repository.linkAccount).toHaveBeenLastCalledWith(owner, "12", { email: "an@example.test" });
        await link({ accountId: "31" }).expect(404);
        expect(repository.linkAccount).toHaveBeenLastCalledWith(owner, "12", { accountId: "31" });
        await link({ accountId: null }).expect(404);
        expect(repository.linkAccount).toHaveBeenLastCalledWith(owner, "12", { accountId: null });
        repository.linkAccount.mockClear();
        for (const body of [{}, { email: null }, { email: "an" }, { email: "an@example.test", accountId: "31" }]) await link(body).expect(400);
        expect(repository.linkAccount).not.toHaveBeenCalled();
    });
});

describe("the permissions of the staff roles", () => {
    it("stay inside one branch and below the owner", () => {
        const { BRANCH_MANAGER, SALES_STAFF, INVENTORY_STAFF } = STAFF_ROLE_PERMISSIONS;
        expect(Object.keys(STAFF_ROLE_PERMISSIONS)).toEqual(["BRANCH_MANAGER", "SALES_STAFF", "INVENTORY_STAFF"]);
        for (const permission of BRANCH_MANAGER) {
            expect(permission === "branch.read" || permission.endsWith(".branch")).toBe(true);
            expect(STORE_OWNER_PERMISSIONS).toContain(permission);
        }
        for (const permission of [...SALES_STAFF, ...INVENTORY_STAFF]) expect(BRANCH_MANAGER).toContain(permission);
        expect(SALES_STAFF.filter((permission) => /^(stock_request|transfer)|inventory\.manage/.test(permission))).toEqual([]);
        expect(INVENTORY_STAFF.filter((permission) => permission.startsWith("order"))).toEqual([]);
        // A staff file holds salaries, and no staff role needs one.
        expect(BRANCH_MANAGER.filter((permission) => permission.startsWith("employee"))).toEqual([]);
    });
});
