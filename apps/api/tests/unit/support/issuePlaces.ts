import type { ZodError } from "zod";

/** Where the input is wrong. Zod and Pydantic word their messages differently, the place is shared. */
export const issuePlaces = (error?: ZodError): string[] => (error?.issues ?? []).flatMap((issue) =>
    (issue.code === "unrecognized_keys" ? issue.keys.map((key) => [...issue.path, key]) : [issue.path])
        .map((path) => path.join(".")));
