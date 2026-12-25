import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const VERSION = "v1";
const [KEY_BYTES, IV_BYTES, TAG_BYTES] = [32, 12, 16];

type Key = { id: string; bytes: Buffer };

/**
 * Locks secrets that the database keeps, with a key the database never sees. A sealed text opens only with the same
 * `place`, so a row copied to another shop is worth nothing. See docs/adr/0007-shop-payment-secrets.md.
 */
export class SecretBox {
    private constructor(private readonly keys: readonly [Key, ...Key[]]) {}

    /** Base64 keys of 32 bytes, separated by commas. The first one seals, all of them open. Without a key there is no box. */
    static fromKeys(list: string): SecretBox | null {
        const [first, ...older] = list.split(",").map((key) => key.trim()).filter(Boolean).map((text): Key => {
            const bytes = Buffer.from(text, "base64");
            if (bytes.length !== KEY_BYTES) throw new TypeError("Every key must be 32 bytes, written in base64.");
            return { id: createHash("sha256").update(bytes).digest("hex").slice(0, 8), bytes };
        });
        return first ? new SecretBox([first, ...older]) : null;
    }

    seal(secret: string, place: string): string {
        const [key] = this.keys;
        const iv = randomBytes(IV_BYTES);
        const cipher = createCipheriv(ALGORITHM, key.bytes, iv, { authTagLength: TAG_BYTES }).setAAD(Buffer.from(place, "utf8"));
        const text = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
        return [VERSION, key.id, ...[iv, cipher.getAuthTag(), text].map((part) => part.toString("base64url"))].join(".");
    }

    /** Throws when the text was changed, belongs somewhere else or was sealed with a key this box does not have. */
    open(sealed: string, place: string): string {
        const [version, keyId, ...rest] = sealed.split(".");
        const key = this.keys.find(({ id }) => id === keyId);
        if (version !== VERSION || !key || rest.length !== 3) throw new Error("The secret cannot be opened with the keys of this server.");
        const [iv, tag, text] = rest.map((part) => Buffer.from(part, "base64url"));
        const decipher = createDecipheriv(ALGORITHM, key.bytes, iv, { authTagLength: TAG_BYTES })
            .setAAD(Buffer.from(place, "utf8")).setAuthTag(tag);
        return Buffer.concat([decipher.update(text), decipher.final()]).toString("utf8");
    }
}

/** For the check of the environment at start, so that a broken key stops the server and not the first owner. */
export const isSecretKeyList = (list: string): boolean => {
    try { SecretBox.fromKeys(list); return true; } catch { return false; }
};
