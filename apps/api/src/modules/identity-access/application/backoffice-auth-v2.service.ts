import { passwordTag } from "../../../security/v2-access-token.js";
import { logger } from "../../../observability/logger.js";
import { isBackofficeContext, type V2AccessContext, type V2AccessContextReader } from "./access-context.js";
import { PASSWORD_TIMING_HASH, type PasswordHasher } from "./password-hasher.js";

type BackofficeAccountStatus = "pending" | "active" | "locked" | "inactive";

export type BackofficeCredential = {
    accountId: string;
    passwordHash: string | null;
    accountStatus: BackofficeAccountStatus;
};

/** Port for the minimal credential reads and audit update required by login. */
export interface BackofficeAuthV2Repository {
    findCredentialByUsername: (username: string) => Promise<BackofficeCredential | null>;
    recordSuccessfulLogin: (accountId: string) => Promise<void>;
}

export type BackofficeLoginInput = {
    username: string;
    password: string;
};

export type BackofficeLoginResult =
    | { kind: "authenticated"; passwordTag: string; context: V2AccessContext }
    | { kind: "invalid_credentials" }
    | { kind: "authentication_unavailable" };

/**
 * Backoffice password authentication. It intentionally returns a generic
 * credential failure for unknown, inactive and unauthorized accounts, and
 * never lets a CUSTOMER assignment enter an internal session.
 */
export class BackofficeAuthV2Service {
    constructor(
        private readonly dependencies: {
            repository: BackofficeAuthV2Repository;
            accessContexts: V2AccessContextReader;
            passwordHasher: PasswordHasher;
        },
    ) {}

    /** Without a shop the account signs in to happyshop. */
    async login(input: BackofficeLoginInput, storeId?: string): Promise<BackofficeLoginResult> {
        let credential: BackofficeCredential | null;
        try {
            credential = await this.dependencies.repository.findCredentialByUsername(input.username.trim());
        } catch (error) {
            this.logUnavailable("credential_lookup", error);
            return { kind: "authentication_unavailable" };
        }

        let passwordMatches: boolean;
        try {
            passwordMatches = await this.dependencies.passwordHasher.compare(
                input.password,
                credential?.passwordHash ?? PASSWORD_TIMING_HASH,
            );
        } catch (error) {
            this.logUnavailable("password_compare", error);
            return { kind: "authentication_unavailable" };
        }

        if (!credential || credential.accountStatus !== "active" || !credential.passwordHash || !passwordMatches) {
            return { kind: "invalid_credentials" };
        }

        let context: V2AccessContext | null;
        try {
            context = await this.dependencies.accessContexts.findActiveByAccountId(credential.accountId, storeId);
        } catch (error) {
            this.logUnavailable("access_context", error);
            return { kind: "authentication_unavailable" };
        }
        if (!context || !isBackofficeContext(context)) return { kind: "invalid_credentials" };

        try {
            await this.dependencies.repository.recordSuccessfulLogin(credential.accountId);
        } catch {
            // The credential and active authorization context are authoritative;
            // a best-effort audit timestamp must not turn a valid login into a failure.
        }

        return { kind: "authenticated", passwordTag: passwordTag(credential.passwordHash), context };
    }

    private logUnavailable(operation: string, error: unknown): void {
        logger.error("backoffice_auth_v2.authentication_unavailable", {
            operation,
            errorName: error instanceof Error ? error.name : "UnknownError",
        });
    }
}
