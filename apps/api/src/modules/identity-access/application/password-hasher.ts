import bcrypt from "bcryptjs";
import { createHash } from "node:crypto";

/**
 * Password work is isolated behind a port so authentication use-cases do not
 * depend on bcrypt and can be tested without an expensive hash implementation.
 */
export interface PasswordHasher {
    hash: (password: string) => Promise<string>;
    compare: (password: string, passwordHash: string) => Promise<boolean>;
}

// The envelope distinguishes new credentials from existing raw bcrypt hashes.
// SHA-384 base64 is 64 ASCII bytes, below bcrypt's 72-byte input limit. Domain
// separation avoids reusing an ordinary leaked password digest as bcrypt input.
const FULL_PASSWORD_PREFIX = "$happyshop-bcrypt-sha384-v1$";
const fullPasswordInput = (password: string): string => createHash("sha384")
    .update("HappyShop/password/bcrypt-sha384/v1\0", "utf8")
    .update(password, "utf8")
    .digest("base64");

export const bcryptPasswordHasher: PasswordHasher = {
    hash: async (password) => FULL_PASSWORD_PREFIX + await bcrypt.hash(fullPasswordInput(password), 12),
    compare: async (password, passwordHash) => {
        if (passwordHash.startsWith(FULL_PASSWORD_PREFIX)) {
            return bcrypt.compare(fullPasswordInput(password), passwordHash.slice(FULL_PASSWORD_PREFIX.length));
        }
        // A legacy hash cannot prove any bytes beyond 72. Preserve its supported
        // credentials, but never silently accept a suffix that was discarded.
        // Perform the comparison even for rejected lengths to retain bcrypt work.
        const matches = await bcrypt.compare(password, passwordHash);
        return Buffer.byteLength(password, "utf8") <= 72 && matches;
    },
};

// A valid non-secret bcrypt value used for an equivalent password comparison
// when a credential is unknown, disabled, or passwordless. It is not usable as
// an account credential.
export const PASSWORD_TIMING_HASH = "$2b$12$75xwIK3SpomlWW7XQNMOZOAGXr3wJc2hQmJ8f/24eimgflwba8cKC";
