import type { Request, RequestHandler, Response } from "express";
import { z } from "zod";
import { reportDependencyFailure } from "../../observability/dependency-failure.js";

/** Where a request went wrong: `path` leads to the field in the request, `code` says why. */
export type ProblemDetail = Readonly<{ path: readonly (string | number)[]; code: string }>;

/** An answer other than success that the caller can act on. */
export class RequestProblem extends Error {
    constructor(readonly status: 400 | 401 | 403 | 404 | 409 | 422 | 429 | 503, readonly code: string, readonly details?: readonly ProblemDetail[],
        readonly retryAfterSeconds?: number) { super(code); }
}

export const problemDetails = (error: z.ZodError): ProblemDetail[] => error.issues.flatMap((issue): ProblemDetail[] => {
    const path = issue.path.map((step) => typeof step === "number" ? step : String(step));
    // Name every key that does not belong instead of the object that holds them.
    if (issue.code === "unrecognized_keys") return issue.keys.map((key) => ({ path: [...path, key], code: "unknown_field" }));
    return [{ path, code: issue.code === "custom" ? issue.message : issue.code }];
});

export const invalidInput = (details: readonly ProblemDetail[]) => new RequestProblem(400, "INVALID_INPUT", details);

/** Runs one action and answers `{ data }`, or `{ error: { code, message, details?, requestId } }`. */
export const dataEndpoint = (dependency: string, action: (request: Request, response: Response) => Promise<unknown>, status?: number): RequestHandler =>
    async (request, response) => {
        const fail = ({ status: http, code, details }: Pick<RequestProblem, "code" | "details"> & { status: number }) =>
            response.status(http).json({ error: { code, message: code, ...(details ? { details } : {}),
                requestId: (request as Request & { requestId?: string }).requestId } });
        try {
            const data = await action(request, response);
            const id = (data as { id?: unknown } | null)?.id;
            if (typeof id === "string") response.locals.auditResourceId = id;
            response.status(status ?? response.statusCode).json({ data });
        } catch (error) {
            if (error instanceof z.ZodError) fail(invalidInput(problemDetails(error)));
            else if (error instanceof RequestProblem) {
                if (error.retryAfterSeconds) response.setHeader("Retry-After", error.retryAfterSeconds);
                fail(error);
            }
            else {
                reportDependencyFailure(dependency, error);
                fail({ status: 503, code: "SERVICE_UNAVAILABLE" });
            }
        }
    };
