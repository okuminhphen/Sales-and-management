import { createHmac, randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { env } from "../config/env.js";
import { serializeEntityId, type EntityId } from "../shared/contracts/database-scalars.js";

const JWT_ISSUER = "sales-and-management-api";
const JWT_AUDIENCE = "sales-and-management-web";
// Pin the algorithm so a token header can never choose how it is verified.
const JWT_ALGORITHM = "HS256" as const;

const entityIdSchema = z.string().transform((value, context): EntityId => {
    try {
        return serializeEntityId(value);
    } catch (error) {
        context.addIssue({
            code: "custom",
            message: error instanceof Error ? error.message : "Entity ID is invalid.",
        });
        return z.NEVER;
    }
});

const roleScopeSchema = z.discriminatedUnion("type", [
    z.object({ type: z.literal("global") }),
    z.object({ type: z.literal("store"), storeId: entityIdSchema }),
    z.object({ type: z.literal("branch"), branchId: entityIdSchema }),
]);

const roleGrantClaimSchema = z.object({
    roleCode: z.string().regex(/^[A-Z][A-Z0-9_]{1,99}$/),
    scope: roleScopeSchema,
});

export const v2AccessTokenClaimsSchema = z.object({
    version: z.literal(2),
    accountId: entityIdSchema,
    customerId: entityIdSchema.nullable(),
    employeeId: entityIdSchema.nullable(),
    roleGrants: z.array(roleGrantClaimSchema).min(1),
}).superRefine((claims, context) => {
    const grantKeys = new Set<string>();
    for (const grant of claims.roleGrants) {
        const scopeKey = grant.scope.type === "global"
            ? "GLOBAL"
            : grant.scope.type === "store" ? `STORE:${grant.scope.storeId}` : `BRANCH:${grant.scope.branchId}`;
        const grantKey = `${grant.roleCode}:${scopeKey}`;
        if (grantKeys.has(grantKey)) {
            context.addIssue({
                code: "custom",
                path: ["roleGrants"],
                message: "Role grants must not contain the same role and scope more than once.",
            });
            return;
        }
        grantKeys.add(grantKey);
    }
});

export type V2AccessTokenClaims = z.infer<typeof v2AccessTokenClaimsSchema>;
export type V2AccessTokenInput = z.input<typeof v2AccessTokenClaimsSchema>;

export const signV2AccessToken = (claims: V2AccessTokenInput): string =>
    jwt.sign(v2AccessTokenClaimsSchema.parse(claims), env.JWT_SECRET, {
        algorithm: JWT_ALGORITHM,
        expiresIn: "15m",
        issuer: JWT_ISSUER,
        audience: JWT_AUDIENCE,
    });

export const sessionLifetime = 12 * 3600;
const MAX_FUTURE_IAT_SECONDS = 60;
const seconds = () => Math.floor(Date.now() / 1000);
const sessionSchema = z.object({
    sid: z.string().uuid(),
    startedAt: z.number().int().positive(),
    passwordTag: z.string().regex(/^[a-f0-9]{32}$/),
    iat: z.number().int().positive(),
    exp: z.number().int().positive(),
});
export type RenewalClaims = V2AccessTokenClaims & z.infer<typeof sessionSchema>;

// Domain-separated, truncated marker of the exact credential checked by the login service.
export const passwordTag = (hash: string): string =>
    createHmac("sha256", env.JWT_SECRET).update("sales:session:password:v1\0").update(hash).digest("hex").slice(0, 32);

export const signSessionToken = (claims: V2AccessTokenInput, tag: string,
    previous?: Pick<RenewalClaims, "sid" | "startedAt">): string => {
    const now = seconds();
    const startedAt = previous?.startedAt ?? now;
    // A slower replica cannot issue a token dated before the original login.
    const iat = Math.max(now, startedAt);
    const exp = Math.min(now + 900, startedAt + sessionLifetime);
    const session = sessionSchema.parse({ sid: previous?.sid ?? randomUUID(), startedAt, passwordTag: tag, iat, exp });
    return jwt.sign({ ...v2AccessTokenClaimsSchema.parse(claims), ...session }, env.JWT_SECRET, {
        algorithm: JWT_ALGORITHM, issuer: JWT_ISSUER, audience: JWT_AUDIENCE,
    });
};

/** Only for renewal and closing a session. Never use this to authorize a resource. */
export const readRenewableSession = (token: string | null): RenewalClaims | null => {
    if (!token) return null;
    try {
        const payload = jwt.verify(token, env.JWT_SECRET, {
            algorithms: [JWT_ALGORITHM], issuer: JWT_ISSUER, audience: JWT_AUDIENCE, ignoreExpiration: true,
        });
        const session = sessionSchema.parse(payload);
        const { startedAt, iat, exp } = session;
        const now = seconds();
        if (startedAt > iat || iat > now + MAX_FUTURE_IAT_SECONDS || exp <= iat || exp > iat + 900 || exp > startedAt + sessionLifetime
            || now >= iat + 7200 || now >= startedAt + sessionLifetime) return null;
        return { ...v2AccessTokenClaimsSchema.parse(payload), ...session };
    } catch { return null; }
};

export const verifyV2AccessToken = (token: string): V2AccessTokenClaims =>
    v2AccessTokenClaimsSchema.parse(jwt.verify(token, env.JWT_SECRET, {
        algorithms: [JWT_ALGORITHM],
        issuer: JWT_ISSUER,
        audience: JWT_AUDIENCE,
    }));
