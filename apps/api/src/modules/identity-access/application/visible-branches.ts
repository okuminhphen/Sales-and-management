import { serializeEntityId, type EntityId } from "../../../shared/contracts/database-scalars.js";
import { RequestProblem } from "../../../shared/http/data-endpoint.js";
import { hasStorePermission, type V2AccessContext } from "./access-context.js";

/** The branches whose work the caller may read, or null for the whole shop. Refuses a branch that is not theirs. */
export const visibleBranches = (context: V2AccessContext, permission: "order.read" | "report.read", wanted?: EntityId): readonly EntityId[] | null => {
    if (hasStorePermission(context, `${permission}.global`)) return wanted ? [wanted] : null;
    const own = new Set(context.grants.flatMap(({ roleCode, scope, permissions }) =>
        roleCode !== "CUSTOMER" && scope.type === "branch" && permissions.includes(`${permission}.branch`) ? [serializeEntityId(scope.branchId)] : []));
    if (wanted ? !own.has(wanted) : own.size === 0) throw new RequestProblem(403, "FORBIDDEN");
    return wanted ? [wanted] : [...own];
};
