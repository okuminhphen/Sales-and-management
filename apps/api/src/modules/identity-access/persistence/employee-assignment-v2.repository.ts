import { violatedUniqueConstraint } from "../../../database/v2/unique-violation.js";
import { Op, QueryTypes, UniqueConstraintError, type Transaction } from "sequelize";
import type { V2Persistence } from "../../../database/v2/persistence.js";
import { retryV2Transaction } from "../../../database/v2/transaction-retry.js";
import { serializeDatabaseEntityId, serializeMoney, type EntityId } from "../../../shared/contracts/database-scalars.js";
import { STAFF_ROLES } from "../application/access-context.js";
import type { AccountLink, EmployeeAssignmentResult, EmployeeAssignmentV2Repository, StaffAccess, StaffGrant,
    StaffGrantsResult } from "../application/employee-assignment-v2.service.js";
import type { EmployeeProfile } from "../application/employee-v2.service.js";
import type { StoreScope } from "../../stores/application/store-scope.js";
import type { AccountAttributes, AccountRoleAttributes, BranchAttributes,
    EmployeeAttributes } from "./identity-access.models.js";
import { getIdentityAccessModel, type IdentityAccessModel } from "./identity-access.model-types.js";

const profile = (employee: EmployeeAttributes): EmployeeProfile => ({
    id: serializeDatabaseEntityId(employee.id),
    accountId: employee.accountId === null ? null : serializeDatabaseEntityId(employee.accountId),
    branchId: serializeDatabaseEntityId(employee.branchId),
    code: employee.code, fullName: employee.fullName, position: employee.position,
    phone: employee.phone, email: employee.email,
    salary: employee.salary === null ? null : serializeMoney(employee.salary),
    status: employee.status, hiredAt: employee.hiredAt,
});

class EmployeeBranchChanged extends Error {}

export class SequelizeEmployeeAssignmentV2Repository implements EmployeeAssignmentV2Repository {
    private readonly account: IdentityAccessModel<AccountAttributes>;
    private readonly employee: IdentityAccessModel<EmployeeAttributes>;
    private readonly branch: IdentityAccessModel<BranchAttributes>;
    private readonly accountRole: IdentityAccessModel<AccountRoleAttributes>;

    constructor(private readonly persistence: V2Persistence) {
        this.account = getIdentityAccessModel<AccountAttributes>(persistence, "Account");
        this.employee = getIdentityAccessModel<EmployeeAttributes>(persistence, "Employee");
        this.branch = getIdentityAccessModel<BranchAttributes>(persistence, "Branch");
        this.accountRole = getIdentityAccessModel<AccountRoleAttributes>(persistence, "AccountRole");
    }

    async linkAccount(scope: StoreScope, employeeId: EntityId, link: AccountLink): Promise<EmployeeAssignmentResult> {
        try {
            return await retryV2Transaction(() => this.persistence.inTransaction(async (transaction) => {
                const employee = await this.employee.findOne({ where: { id: employeeId, storeId: scope.storeId },
                    transaction, lock: transaction.LOCK.UPDATE });
                if (!employee) return { kind: "employee_not_found" };
                if (employee.dataValues.status !== "active") return { kind: "employee_not_active" };
                const previous = employee.dataValues.accountId === null ? null : serializeDatabaseEntityId(employee.dataValues.accountId);
                let accountId: EntityId | null = null;
                if ("email" in link || link.accountId !== null) {
                    // Nobody proved to own an unverified email, so it must not lead a role to whoever typed it at sign-up.
                    const account = await this.account.findOne({ where: "email" in link
                        ? { email: link.email, emailVerifiedAt: { [Op.ne]: null } } : { id: link.accountId as EntityId },
                        transaction, lock: transaction.LOCK.UPDATE });
                    if (!account || account.dataValues.status !== "active") {
                        return { kind: "account_not_active_or_not_found" };
                    }
                    accountId = serializeDatabaseEntityId(account.dataValues.id);
                }
                if (previous === accountId) return { kind: "updated", employee: profile(employee.dataValues) };
                if (accountId !== null) {
                    // Linking must not activate stale backoffice grants that were
                    // assigned while the account lacked an employee profile. Grants of other shops stay inert here.
                    const roles = await this.persistence.sequelize.query<{ id: string }>(
                        "SELECT ar.id FROM account_roles ar JOIN roles r ON r.id = ar.role_id WHERE ar.account_id = ? AND r.code <> 'CUSTOMER' AND (ar.store_id IS NULL OR ar.store_id = ?) LIMIT 1 FOR UPDATE",
                        { replacements: [accountId, scope.storeId], transaction, type: QueryTypes.SELECT });
                    if (roles.length) return { kind: "account_roles_require_review" };
                }
                // Without a staff file no route could reach these roles again, and they would block the next link of this account.
                if (previous !== null) await this.accountRole.destroy({ where: { accountId: previous, storeId: scope.storeId }, transaction });
                await employee.update({ accountId, updatedAt: new Date() }, { transaction });
                return { kind: "updated", employee: profile(employee.dataValues) };
            }));
        } catch (error) {
            if (error instanceof UniqueConstraintError
                && violatedUniqueConstraint(error) === "uq_employees_account") {
                return { kind: "account_already_linked" };
            }
            throw error;
        }
    }

    async transfer(scope: StoreScope, employeeId: EntityId, targetBranchId: EntityId): Promise<EmployeeAssignmentResult> {
        for (let attempt = 0; attempt < 3; attempt += 1) {
            try {
                return await retryV2Transaction(() => this.persistence.inTransaction(async (transaction) => {
            // Lock branches in a stable order before the employee so manager
            // assignment and deactivation use the same lock order.
            const current = await this.employee.findOne({ where: { id: employeeId, storeId: scope.storeId }, transaction });
            if (!current) return { kind: "employee_not_found" };
            const currentBranchId = serializeDatabaseEntityId(current.dataValues.branchId);
            if (currentBranchId === targetBranchId) return { kind: "same_branch" };
            const branchIds = [currentBranchId, targetBranchId].sort((a, b) =>
                BigInt(a) < BigInt(b) ? -1 : 1);
            const branches = await this.branch.findAll({ where: { id: { [Op.in]: branchIds }, storeId: scope.storeId },
                order: [["id", "ASC"]], transaction, lock: transaction.LOCK.UPDATE });
            if (branches.length !== 2) return { kind: "branch_not_found" };
            const employee = await this.employee.findOne({ where: { id: employeeId, storeId: scope.storeId },
                transaction, lock: transaction.LOCK.UPDATE });
            if (!employee) return { kind: "employee_not_found" };
            if (employee.dataValues.status !== "active") return { kind: "employee_not_active" };
            if (serializeDatabaseEntityId(employee.dataValues.branchId) !== currentBranchId) {
                // Another transfer raced this read; retry the entire operation.
                throw new EmployeeBranchChanged();
            }
            const oldBranch = branches.find((branch) => serializeDatabaseEntityId(branch.dataValues.id) === currentBranchId)!;
            if (oldBranch.dataValues.managerEmployeeId !== null
                && serializeDatabaseEntityId(oldBranch.dataValues.managerEmployeeId) === employeeId) {
                await oldBranch.update({ managerEmployeeId: null, updatedAt: new Date() }, { transaction });
            }
            if (employee.dataValues.accountId !== null) {
                const accountId = serializeDatabaseEntityId(employee.dataValues.accountId);
                await this.accountRole.destroy({ where: { accountId, scopeType: "branch", branchId: currentBranchId },
                    transaction });
            }
            await employee.update({ branchId: targetBranchId, updatedAt: new Date() }, { transaction });
            return { kind: "updated", employee: profile(employee.dataValues) };
                }));
            } catch (error) {
                if (error instanceof EmployeeBranchChanged && attempt < 2) continue;
                throw error;
            }
        }
        throw new EmployeeBranchChanged();
    }

    async readGrants(scope: StoreScope, employeeId: EntityId): Promise<StaffGrantsResult> {
        const employee = await this.employee.findOne({ where: { id: employeeId, storeId: scope.storeId } });
        return employee ? { kind: "grants", access: await this.accessOf(scope, employee.dataValues) } : { kind: "employee_not_found" };
    }

    async replaceGrants(scope: StoreScope, employeeId: EntityId, grant: StaffGrant | null, actorAccountId: EntityId): Promise<StaffGrantsResult> {
        return retryV2Transaction(() => this.persistence.inTransaction(async (transaction) => {
            // Branch before employee, like transfer. The new role refers to the branch, so it would lock it later anyway.
            if (grant) await this.branch.findOne({ where: { id: grant.branchId, storeId: scope.storeId },
                transaction, lock: transaction.LOCK.KEY_SHARE });
            const employee = await this.employee.findOne({ where: { id: employeeId, storeId: scope.storeId },
                transaction, lock: transaction.LOCK.UPDATE });
            if (!employee) return { kind: "employee_not_found" };
            if (employee.dataValues.status !== "active") return { kind: "employee_not_active" };
            if (employee.dataValues.accountId === null) return { kind: "account_not_linked" };
            const accountId = serializeDatabaseEntityId(employee.dataValues.accountId);
            let role: { id: number } | undefined;
            if (grant) {
                const account = await this.account.findByPk(accountId, { transaction });
                if (account?.dataValues.status !== "active") return { kind: "account_not_active" };
                // A branch of another shop gets this answer too.
                if (serializeDatabaseEntityId(employee.dataValues.branchId) !== grant.branchId) return { kind: "employee_branch_changed" };
                role = (await this.staffRoles(transaction)).find(({ code }) => code === grant.roleCode);
                if (!role) return { kind: "role_not_ready" };
            }
            const current = await this.accountRole.findAll({ where: { accountId, storeId: scope.storeId },
                transaction, lock: transaction.LOCK.UPDATE });
            const scopeKey = grant && `BRANCH:${grant.branchId}`;
            const kept = current.find(({ dataValues }) => dataValues.roleId === role?.id && dataValues.scopeKey === scopeKey);
            const removed = current.filter((assignment) => assignment !== kept).map(({ dataValues }) => dataValues.id);
            if (removed.length) await this.accountRole.destroy({ where: { id: { [Op.in]: removed } }, transaction });
            if (grant && role && scopeKey && !kept) {
                await this.accountRole.create({ storeId: scope.storeId, accountId, roleId: role.id, scopeType: "branch", scopeKey,
                    branchId: grant.branchId, assignedByAccountId: actorAccountId, assignedAt: new Date() }, { transaction });
            }
            return { kind: "grants", access: await this.accessOf(scope, employee.dataValues, transaction) };
        }));
    }

    private async accessOf(scope: StoreScope, employee: EmployeeAttributes, transaction?: Transaction): Promise<StaffAccess> {
        const accountId = employee.accountId === null ? null : serializeDatabaseEntityId(employee.accountId);
        const grants = accountId === null ? [] : await this.persistence.sequelize.query<{ roleCode: string; branchId: string | null }>(
            `SELECT r.code AS "roleCode", ar.branch_id AS "branchId" FROM account_roles ar JOIN roles r ON r.id = ar.role_id
             WHERE ar.account_id = ? AND ar.store_id = ? ORDER BY ar.id`,
            { replacements: [accountId, scope.storeId], transaction, type: QueryTypes.SELECT });
        return {
            employeeId: serializeDatabaseEntityId(employee.id),
            branchId: serializeDatabaseEntityId(employee.branchId),
            accountId,
            grants: grants.map(({ roleCode, branchId }) => ({ roleCode, branchId: branchId === null ? null : serializeDatabaseEntityId(branchId) })),
            roles: (await this.staffRoles(transaction)).map(({ code, name, description }) => ({ code, name, description })),
        };
    }

    /** The staff roles that the seed has given their permissions to, in the order of the policy. */
    private async staffRoles(transaction?: Transaction) {
        const roles = await this.persistence.sequelize.query<{ id: number; code: string; name: string; description: string | null }>(
            `SELECT id, code, name, description FROM roles r WHERE code IN (:codes)
             AND EXISTS (SELECT 1 FROM role_permissions rp WHERE rp.role_id = r.id)`,
            { replacements: { codes: STAFF_ROLES }, transaction, type: QueryTypes.SELECT });
        return STAFF_ROLES.flatMap((code) => roles.filter((role) => role.code === code));
    }
}
