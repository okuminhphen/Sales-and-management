import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { SecretBox } from "../../src/security/secret-box.js";

const key = () => randomBytes(32).toString("base64");

describe("SecretBox", () => {
    it("gives a secret back only for the place it was sealed for", () => {
        const box = SecretBox.fromKeys(key())!;
        const sealed = box.seal("vnpay-secret-of-a", "shop:1:AAAA1111");
        expect(sealed).not.toContain("vnpay-secret-of-a");
        expect(box.open(sealed, "shop:1:AAAA1111")).toBe("vnpay-secret-of-a");
        expect(() => box.open(sealed, "shop:2:AAAA1111")).toThrow();
        expect(() => box.open(sealed, "shop:1:BBBB2222")).toThrow();
    });

    it("never seals the same secret into the same text", () => {
        const box = SecretBox.fromKeys(key())!;
        expect(box.seal("same", "x")).not.toBe(box.seal("same", "x"));
    });

    it("refuses a text that was changed or cut", () => {
        const box = SecretBox.fromKeys(key())!;
        const sealed = box.seal("secret", "x");
        const parts = sealed.split(".");
        const flipped = Buffer.from(parts[4]!, "base64url"); flipped[0]! ^= 1;
        expect(() => box.open([...parts.slice(0, 4), flipped.toString("base64url")].join("."), "x")).toThrow();
        expect(() => box.open(parts.slice(0, 4).join("."), "x")).toThrow();
        // A shorter tag is easier to guess, so it must not be accepted.
        expect(() => box.open([...parts.slice(0, 3), Buffer.from(parts[3]!, "base64url").subarray(0, 4).toString("base64url"), parts[4]].join("."), "x")).toThrow();
        expect(() => box.open("", "x")).toThrow();
    });

    it("reads with an older key after the key was replaced, and writes with the new one", () => {
        const [old, next] = [key(), key()];
        const before = SecretBox.fromKeys(old)!.seal("secret", "x");
        const box = SecretBox.fromKeys(`${next}, ${old}`)!;
        expect(box.open(before, "x")).toBe("secret");
        const after = box.seal("secret", "x");
        expect(SecretBox.fromKeys(next)!.open(after, "x")).toBe("secret");
        expect(() => SecretBox.fromKeys(old)!.open(after, "x")).toThrow();
    });

    it("does not exist without a key, and refuses a weak one", () => {
        expect(SecretBox.fromKeys("")).toBeNull();
        expect(() => SecretBox.fromKeys("short")).toThrow();
        expect(() => SecretBox.fromKeys(`${key()},${Buffer.alloc(16).toString("base64")}`)).toThrow();
    });
});
