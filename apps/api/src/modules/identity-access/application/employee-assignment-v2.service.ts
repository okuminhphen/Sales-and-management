import { reportDependencyFailure } from "../../../observability/dependency-failure.js";
import { serializeEntityId, type EntityId } from "../../../shared/contracts/database-scalars.js";
import type { StoreScope } from "../../stores/application/store-scope.js";
import { hasStorePermission, type StaffRole, type V2AccessContext } from "./access-context.js";
import type { EmployeeProfile } from "./employee-v2.service.js";

export type EmployeeAssignmentResult =
    | { kind: "updated"; employee: EmployeeProfile }
    | { kind: "forbidden" | "invalid_input" | "employee_not_found" | "employee_not_active"
        | "branch_not_found" | "same_branch" | "account_not_active_or_not_found"
        | "account_already_linked" | "account_roles_require_review" | "assignment_unavailable" };

/** An owner knows the email of an employee, not the number of their account. */
export type AccountLink = { accountId: EntityId | null } | { email: string };
export type StaffGrant = { roleCode: StaffRole; branchId: EntityId };
export type StaffAccess = {
    employeeId: EntityId;
    branchId: EntityId;
    accountId: EntityId | null;
    grants: readonly { roleCode: string; branchId: EntityId | null }[];
    /** Roles that can be given. A database that was not seeded again after an update offers none. */
    roles: readonly { code: string; name: string; description: string | null }[];
};
export type StaffGrantsResult =
    | { kind: "grants"; access: StaffAccess }
    | { kind: "forbidden" | "invalid_input" | "employee_not_found" | "employee_not_active" | "account_not_linked"
        | "account_not_active" | "employee_branch_changed" | "role_not_ready" | "assignment_unavailable" };

export interface EmployeeAssignmentV2Repository {
    linkAccount: (scope: StoreScope, employeeId: EntityId, link: AccountLink) => Promise<EmployeeAssignmentResult>;
    transfer: (scope: StoreScope, employeeId: EntityId, branchId: EntityId) => Promise<EmployeeAssignmentResult>;
    readGrants: (scope: StoreScope, employeeId: EntityId) => Promise<StaffGrantsResult>;
    /** Leaves the employee with this one role in the shop, or with none. */
    replaceGrants: (scope: StoreScope, employeeId: EntityId, grant: StaffGrant | null, actorAccountId: EntityId) => Promise<StaffGrantsResult>;
}

const id = (value: string): EntityId | null => {
    try { return serializeEntityId(value); } catch { return null; }
};

/** Changes to identity or branch scope require a global HR grant and explicit audit. */
export class EmployeeAssignmentV2Service {
    constructor(private readonly dependencies: { repository: EmployeeAssignmentV2Repository }) {}

    async linkAccount(context: V2AccessContext, rawEmployeeId: string,
        target: { accountId: string | null } | { email: string }): Promise<EmployeeAssignmentResult> {
        if (!hasStorePermission(context, "employee.manage.global")) return { kind: "forbidden" };
        const employeeId = id(rawEmployeeId);
        const accountId = "email" in target || target.accountId === null ? null : id(target.accountId);
        if (!employeeId || (!("email" in target) && target.accountId !== null && !accountId)) return { kind: "invalid_input" };
        const link: AccountLink = "email" in target ? { email: target.email.trim().toLowerCase() } : { accountId };
        try { return await this.dependencies.repository.linkAccount(context, employeeId, link); }
        catch (error) { reportDependencyFailure("identity-access.employee-assignment", error); return { kind: "assignment_unavailable" }; }
    }

    async transfer(context: V2AccessContext, rawEmployeeId: string, rawBranchId: string): Promise<EmployeeAssignmentResult> {
        if (!hasStorePermission(context, "employee.manage.global")) return { kind: "forbidden" };
        const employeeId = id(rawEmployeeId);
        const branchId = id(rawBranchId);
        if (!employeeId || !branchId) return { kind: "invalid_input" };
        try { return await this.dependencies.repository.transfer(context, employeeId, branchId); }
        catch (error) { reportDependencyFailure("identity-access.employee-assignment", error); return { kind: "assignment_unavailable" }; }
    }

    async readGrants(context: V2AccessContext, rawEmployeeId: string): Promise<StaffGrantsResult> {
        if (!hasStorePermission(context, "employee.manage.global")) return { kind: "forbidden" };
        const employeeId = id(rawEmployeeId);
        if (!employeeId) return { kind: "invalid_input" };
        try { return await this.dependencies.repository.readGrants(context, employeeId); }
        catch (error) { reportDependencyFailure("identity-access.employee-assignment", error); return { kind: "assignment_unavailable" }; }
    }

    /** The caller names the branch too, so a role is never given at a branch the employee has just moved to. */
    async replaceGrants(context: V2AccessContext, rawEmployeeId: string,
        rawGrant: { roleCode: StaffRole; branchId: string } | null): Promise<StaffGrantsResult> {
        if (!hasStorePermission(context, "employee.manage.global")) return { kind: "forbidden" };
        const employeeId = id(rawEmployeeId);
        const actor = id(context.accountId);
        const branchId = rawGrant && id(rawGrant.branchId);
        if (!employeeId || !actor || (rawGrant && !branchId)) return { kind: "invalid_input" };
        const grant = rawGrant && branchId ? { roleCode: rawGrant.roleCode, branchId } : null;
        try { return await this.dependencies.repository.replaceGrants(context, employeeId, grant, actor); }
        catch (error) { reportDependencyFailure("identity-access.employee-assignment", error); return { kind: "assignment_unavailable" }; }
    }
}
