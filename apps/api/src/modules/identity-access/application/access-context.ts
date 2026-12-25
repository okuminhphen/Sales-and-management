import { serializeEntityId } from "../../../shared/contracts/database-scalars.js";

export type V2RoleScope =
    | { type: "global" }
    | { type: "store"; storeId: string }
    | { type: "branch"; branchId: string };

/**
 * Database-derived authorization state. JWT grants are only routing hints;
 * protected operations construct this context from Account/Role data first.
 */
export type V2AccessContext = {
    accountId: string;
    /** The one shop this context was resolved for. Profiles and grants of other shops are not in it. */
    storeId: string;
    customerId: string | null;
    employeeId: string | null;
    grants: readonly {
        roleCode: string;
        scope: V2RoleScope;
        permissions: readonly string[];
    }[];
};

/** Role of `stores.owner_account_id`. It is derived on every request and never stored as an assignment. */
export const STORE_OWNER_ROLE = "STORE_OWNER";

/** Everything needed to run one shop. Accounts, roles and audit belong to the platform. */
export const STORE_OWNER_PERMISSIONS: readonly string[] = [
    "branch.manage.global", "branch.read",
    "catalog.manage.global", "catalog.read",
    "conversation.manage.branch",
    "employee.manage.branch", "employee.manage.global", "employee.read.branch",
    "inventory.manage.branch", "inventory.read.branch",
    "order.manage.branch", "order.manage.global", "order.read.branch", "order.read.global",
    "payment.manage.global", "payment.read.branch", "payment.read.global",
    "refund.approve.global", "report.read.branch", "report.read.global", "return.manage.branch", "shipment.manage.branch",
    "stock_request.manage.branch", "stock_request.read.branch",
    "transfer.manage.branch", "transfer.read.branch",
    "voucher.manage.global", "voucher.read",
];

/**
 * Roles an owner may give to the staff of one branch, and all that each one holds. The seed copies this list to the database.
 * It names only permissions that some operation checks today, so a new feature opens to staff when it is added here.
 */
export const STAFF_ROLE_PERMISSIONS = {
    BRANCH_MANAGER: ["branch.read", "inventory.manage.branch", "inventory.read.branch", "order.manage.branch", "order.read.branch",
        "report.read.branch", "stock_request.manage.branch", "stock_request.read.branch", "transfer.manage.branch", "transfer.read.branch"],
    SALES_STAFF: ["branch.read", "inventory.read.branch", "order.manage.branch", "order.read.branch"],
    INVENTORY_STAFF: ["branch.read", "inventory.manage.branch", "inventory.read.branch",
        "stock_request.manage.branch", "stock_request.read.branch", "transfer.manage.branch", "transfer.read.branch"],
} as const satisfies Record<string, readonly string[]>;
export type StaffRole = keyof typeof STAFF_ROLE_PERMISSIONS;
export const STAFF_ROLES = Object.keys(STAFF_ROLE_PERMISSIONS) as [StaffRole, ...StaffRole[]];

/** Port used by HTTP adapters and use-cases that need current authorization state. */
export interface V2AccessContextReader {
    /** Resolves the account inside one shop. Without a shop it resolves happyshop, for routes that name none. */
    findActiveByAccountId: (accountId: string, storeId?: string) => Promise<V2AccessContext | null>;
}

const matchesEntityId = (actual: string | null, expected: string): boolean => {
    try {
        return actual !== null
            && serializeEntityId(actual) === serializeEntityId(expected);
    } catch {
        return false;
    }
};

export const hasPermission = (context: V2AccessContext, permission: string): boolean =>
    context.grants.some((grant) => grant.permissions.includes(permission));

/** Platform operations must never be authorized by a shop or branch grant. */
export const hasGlobalPermission = (context: V2AccessContext, permission: string): boolean =>
    context.grants.some(
        (grant) => grant.roleCode !== "CUSTOMER"
            && grant.scope.type === "global" && grant.permissions.includes(permission),
    );

/** Shop-wide operations: a platform grant, or a grant for the whole shop of this context. */
export const hasStorePermission = (context: V2AccessContext, permission: string): boolean =>
    hasGlobalPermission(context, permission) || context.grants.some(
        (grant) => grant.scope.type === "store" && matchesEntityId(grant.scope.storeId, context.storeId)
            && grant.permissions.includes(permission),
    );

/** True for the people who run the shop of this context. A customer never is one, whatever else the account may do elsewhere. */
export const isBackofficeContext = (context: V2AccessContext): boolean => {
    const internalGrants = context.grants.filter((grant) => grant.roleCode !== "CUSTOMER");
    if (internalGrants.length === 0) return false;

    // An active employee is mandatory for every scoped internal role. The exceptions
    // are the shop owner and the global SUPER_ADMIN seeded before HR data exists.
    return internalGrants.some((grant) => (
        grant.roleCode === "SUPER_ADMIN" && grant.scope.type === "global"
        || grant.roleCode === STORE_OWNER_ROLE && grant.scope.type === "store"
    )) || context.employeeId !== null;
};

/** A customer role is ownership-scoped, even when its role assignment is GLOBAL. */
export const canAccessCustomer = (
    context: V2AccessContext,
    customerId: string,
): boolean => matchesEntityId(context.customerId, customerId);

/**
 * Authorizes only explicit internal branch/shop/global grants. A CUSTOMER GLOBAL
 * assignment can never satisfy a branch authorization check.
 */
export const canAccessBranch = (
    context: V2AccessContext,
    branchId: string,
    requiredPermission: string,
): boolean => context.grants.some((grant) => {
    if (!grant.permissions.includes(requiredPermission)) return false;

    if (grant.scope.type === "branch") {
        return grant.roleCode !== "CUSTOMER" && requiredPermission.endsWith(".branch")
            && matchesEntityId(grant.scope.branchId, branchId);
    }

    if (grant.scope.type === "store" && !matchesEntityId(grant.scope.storeId, context.storeId)) return false;
    return grant.roleCode !== "CUSTOMER" && requiredPermission.endsWith(".global");
});
