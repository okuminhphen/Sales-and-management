import { logger } from "./logger.js";

/**
 * Application services map infrastructure failures (database, provider, broker) to typed
 * `*_unavailable` results so HTTP never leaks internals. Call this before returning such a
 * result: otherwise the root cause disappears and production incidents cannot be diagnosed.
 * The logger redacts secrets/PII and omits stacks in production.
 */
export const reportDependencyFailure = (scope: string, error: unknown): void => {
    logger.error("application.dependency_failed", { scope, error });
};
