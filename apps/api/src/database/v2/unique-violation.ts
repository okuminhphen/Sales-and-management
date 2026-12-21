import type { UniqueConstraintError } from "sequelize";

/** Name of the violated unique constraint or unique index, as reported by PostgreSQL (SQLSTATE 23505). */
export const violatedUniqueConstraint = (error: UniqueConstraintError): string | undefined => {
    const parent = error.parent as { constraint?: unknown } | undefined;
    return typeof parent?.constraint === "string" ? parent.constraint : undefined;
};
