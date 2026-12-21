/** Reads the id of a single-row `INSERT ... RETURNING id` run with QueryTypes.INSERT. */
export const insertedId = (result: unknown): string => {
    const [rows] = result as [Array<{ id?: unknown }> | undefined, unknown];
    const id = rows?.[0]?.id;
    if (typeof id !== "string" && typeof id !== "number" && typeof id !== "bigint") {
        throw new Error("INSERT ... RETURNING id did not return an id.");
    }
    return String(id);
};
