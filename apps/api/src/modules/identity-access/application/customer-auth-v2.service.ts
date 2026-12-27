import { passwordTag } from "../../../security/v2-access-token.js";
import { reportDependencyFailure } from "../../../observability/dependency-failure.js";
import { logger } from "../../../observability/logger.js";
import {
    bcryptPasswordHasher,
    PASSWORD_TIMING_HASH,
    type PasswordHasher,
} from "./password-hasher.js";
import type { StoreScope } from "../../stores/application/store-scope.js";

export { bcryptPasswordHasher, type PasswordHasher } from "./password-hasher.js";

export type AccountSecurityStatus = "pending" | "active" | "locked" | "inactive";
export type CustomerProfileStatus = "active" | "inactive" | "anonymized";

export type VerificationTokenClaim =
    | { success: true }
    | { success: false; error: "NOT_FOUND" | "EXPIRED" | "EMAIL_MISMATCH" | "ALREADY_CLAIMED" };

/**
 * Adapter port for the short-lived email verification token. The identity-access
 * application layer deliberately does not depend on Redis or the auth HTTP module.
 */
export interface VerificationTokenGateway {
    claim: (token: string, email: string) => Promise<VerificationTokenClaim>;
    release: (token: string) => Promise<boolean>;
    finalize: (token: string) => Promise<boolean>;
}

export type RegisterVerifiedCustomerInput = {
    email: string;
    phone: string;
    username: string;
    passwordHash: string;
};

export type CustomerProfile = { customerId: string; customerStatus: CustomerProfileStatus };

export type CustomerCredential = {
    accountId: string;
    email: string;
    passwordHash: string | null;
    accountStatus: AccountSecurityStatus;
    /** Null when the account may buy but has never used this shop. */
    profile: CustomerProfile | null;
    role: { code: "CUSTOMER"; name: string };
};

export interface CustomerAuthV2Repository {
    registerVerifiedCustomer: (scope: StoreScope, input: RegisterVerifiedCustomerInput) => Promise<
        | { kind: "created"; accountId: string; customerId: string }
        | { kind: "email_already_exists" }
        | { kind: "username_already_exists" }
    >;
    findCredentialByEmailOrPhone: (scope: StoreScope, identifier: string) => Promise<CustomerCredential | null>;
    /** Gives a customer account its profile in one shop, or returns the one it already has there. */
    openProfile: (scope: StoreScope, accountId: string) => Promise<CustomerProfile>;
    recordSuccessfulLogin: (accountId: string) => Promise<void>;
}

export type CustomerRegistrationInput = {
    email: string;
    phone: string;
    username: string;
    password: string;
    emailVerificationToken?: string;
};

export type CustomerRegistrationResult =
    | { kind: "registered"; accountId: string; customerId: string }
    | { kind: "email_already_exists" }
    | { kind: "username_already_exists" }
    | { kind: "verification_email_mismatch" }
    | { kind: "verification_already_claimed" }
    | { kind: "verification_invalid" }
    | { kind: "registration_unavailable" };

export type CustomerLoginInput = {
    emailOrPhone: string;
    password: string;
};

export type CustomerLoginResult =
    | {
        kind: "authenticated";
        passwordTag: string;
        accountId: string;
        customerId: string;
        email: string;
        role: { code: "CUSTOMER"; name: string };
    }
    | { kind: "invalid_credentials" }
    | { kind: "authentication_unavailable" };

const normalizeEmail = (email: string): string => email.trim().toLowerCase();

const normalizeLoginIdentifier = (emailOrPhone: string): string => {
    const identifier = emailOrPhone.trim();
    return identifier.includes("@") ? identifier.toLowerCase() : identifier;
};

export class CustomerAuthV2Service {
    constructor(
        private readonly dependencies: {
            repository: CustomerAuthV2Repository;
            verificationGateway: VerificationTokenGateway;
            passwordHasher: PasswordHasher;
            emailVerificationRequired?: boolean;
        },
    ) {}

    async register(scope: StoreScope, input: CustomerRegistrationInput): Promise<CustomerRegistrationResult> {
        const email = normalizeEmail(input.email);
        const verificationToken = input.emailVerificationToken;
        const verificationRequired = this.dependencies.emailVerificationRequired !== false;

        if (verificationRequired) {
            if (!verificationToken) return { kind: "verification_invalid" };

            let claim: VerificationTokenClaim;
            try {
                claim = await this.dependencies.verificationGateway.claim(verificationToken, email);
            } catch (error) { reportDependencyFailure("identity-access.customer-auth", error);
                return { kind: "registration_unavailable" };
            }

            if (claim.success === false) {
                switch (claim.error) {
                    case "EMAIL_MISMATCH":
                        return { kind: "verification_email_mismatch" };
                    case "ALREADY_CLAIMED":
                        return { kind: "verification_already_claimed" };
                    default:
                        return { kind: "verification_invalid" };
                }
            }
        }

        try {
            const passwordHash = await this.dependencies.passwordHasher.hash(input.password);
            const created = await this.dependencies.repository.registerVerifiedCustomer(scope, {
                email,
                phone: input.phone.trim(),
                username: input.username.trim(),
                passwordHash,
            });

            if (created.kind === "email_already_exists" || created.kind === "username_already_exists") {
                if (verificationToken) await this.releaseVerificationToken(verificationToken);
                return created;
            }

            // Account/Customer/role assignment is committed before the one-time OTP is consumed.
            // A finalize failure is safe to tolerate: the unique account constraint prevents replay,
            // and the short-lived token remains protected by its own TTL.
            if (verificationToken) await this.finalizeVerificationToken(verificationToken);
            return { kind: "registered", accountId: created.accountId, customerId: created.customerId };
        } catch (error) {
            if (verificationToken) await this.releaseVerificationToken(verificationToken);
            logger.error("customer_auth_v2.registration_failed", {
                errorName: error instanceof Error ? error.name : "UnknownError",
            });
            return { kind: "registration_unavailable" };
        }
    }

    /** A closed shop takes no new customers, so there only an existing profile signs in. */
    async login(scope: StoreScope, input: CustomerLoginInput, mayJoin = true): Promise<CustomerLoginResult> {
        let credential: CustomerCredential | null;
        try {
            credential = await this.dependencies.repository.findCredentialByEmailOrPhone(
                scope, normalizeLoginIdentifier(input.emailOrPhone),
            );
        } catch (error) { reportDependencyFailure("identity-access.customer-auth", error);
            return { kind: "authentication_unavailable" };
        }

        let passwordMatches: boolean;
        try {
            passwordMatches = await this.dependencies.passwordHasher.compare(
                input.password,
                credential?.passwordHash ?? PASSWORD_TIMING_HASH,
            );
        } catch (error) { reportDependencyFailure("identity-access.customer-auth", error);
            return { kind: "authentication_unavailable" };
        }
        if (
            !credential
            || credential.accountStatus !== "active"
            || !credential.passwordHash
            || !passwordMatches
        ) return { kind: "invalid_credentials" };

        if (!credential.profile && !mayJoin) return { kind: "invalid_credentials" };
        // The first sign-in to a shop is the first personal use of it. Nothing from other shops is copied.
        let profile: CustomerProfile;
        try {
            profile = credential.profile ?? await this.dependencies.repository.openProfile(scope, credential.accountId);
        } catch (error) { reportDependencyFailure("identity-access.customer-auth", error);
            return { kind: "authentication_unavailable" };
        }
        if (profile.customerStatus !== "active") return { kind: "invalid_credentials" };

        try {
            await this.dependencies.repository.recordSuccessfulLogin(credential.accountId);
        } catch {
            // A successful credential check remains valid if the optional audit timestamp cannot update.
        }

        return {
            kind: "authenticated",
            passwordTag: passwordTag(credential.passwordHash),
            accountId: credential.accountId,
            customerId: profile.customerId,
            email: credential.email,
            role: credential.role,
        };
    }

    private async releaseVerificationToken(token: string): Promise<void> {
        try {
            await this.dependencies.verificationGateway.release(token);
        } catch {
            // The token has a bounded TTL; do not expose storage failures to callers.
        }
    }

    private async finalizeVerificationToken(token: string): Promise<void> {
        try {
            await this.dependencies.verificationGateway.finalize(token);
        } catch {
            // The database commit is authoritative. See the comment at the call site.
        }
    }
}
