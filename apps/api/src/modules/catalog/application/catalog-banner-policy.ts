import { hasStorePermission, type V2AccessContext } from "../../identity-access/application/access-context.js";

/** SUPER_ADMIN may legitimately have no employee profile; CUSTOMER grants never confer admin access. */
export const canManageBanners = (context: V2AccessContext): boolean =>
    hasStorePermission(context, "catalog.manage.global");
