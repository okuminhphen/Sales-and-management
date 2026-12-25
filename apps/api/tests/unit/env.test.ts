import { describe, expect, it } from "vitest";
import { parseEnv } from "../../src/config/env.js";

describe("parseEnv", () => {
    it("applies safe local defaults", () => {
        const result = parseEnv({ NODE_ENV: "test" });

        expect(result.API_PORT).toBe(8080);
        expect(result.DATABASE_NAME).toBe("sale_and_managements_db");
        expect(result.AI_SERVICE_URL).toBe("http://localhost:8000");
        expect(result.VNP_URL).toContain("sandbox.vnpayment.vn");
        expect(result.RECAPTCHA_ENABLED).toBe(false);
        expect(result.EMAIL_VERIFICATION_ENABLED).toBe(true);
    });

    it("requires a reCAPTCHA secret when server-side enforcement is enabled", () => {
        expect(() =>
            parseEnv({ NODE_ENV: "test", RECAPTCHA_ENABLED: "true", RECAPTCHA_SECRET_KEY: "" })
        ).toThrow(/RECAPTCHA_SECRET_KEY must be set/);
    });

    it("requires the token of the AI service when the store assistant is on", () => {
        const on = { NODE_ENV: "test", STORE_ASSISTANT_ENABLED: "true" };
        expect(() => parseEnv(on)).toThrow(/AI_INTERNAL_TOKEN must be set/);
        expect(parseEnv({ ...on, AI_INTERNAL_TOKEN: "local" }).STORE_ASSISTANT_ENABLED).toBe(true);
        expect(() => parseEnv({ ...on, NODE_ENV: "production", AI_INTERNAL_TOKEN: "local" })).toThrow(/AI_INTERNAL_TOKEN must be set/);
    });

    it("rejects production configuration that disables reCAPTCHA", () => {
        expect(() =>
            parseEnv({
                NODE_ENV: "production",
                JWT_SECRET: "a-secure-production-secret-of-32-plus-chars",
                VNP_TMN_CODE: "merchant",
                VNP_HASH_SECRET: "payment-secret",
                PAYMENT_WEBHOOK_SECRET: "webhook-secret",
                RESEND_API_KEY: "re_test_key_123",
                OTP_HMAC_SECRET: "strong-production-secret-min-16-bytes",
                EMAIL_PROVIDER: "resend",
                EMAIL_FROM: "HappyShop <no-reply@happyshop.vn>",
                RECAPTCHA_ENABLED: "false",
            })
        ).toThrow(/RECAPTCHA_ENABLED must be true in production/);
    });

    it("rejects production configuration that disables email verification", () => {
        expect(() =>
            parseEnv({
                NODE_ENV: "production",
                JWT_SECRET: "a-secure-production-secret-of-32-plus-chars",
                VNP_TMN_CODE: "merchant",
                VNP_HASH_SECRET: "payment-secret",
                PAYMENT_WEBHOOK_SECRET: "webhook-secret",
                RESEND_API_KEY: "re_test_key_123",
                OTP_HMAC_SECRET: "strong-production-secret-min-16-bytes",
                EMAIL_PROVIDER: "resend",
                EMAIL_FROM: "HappyShop <no-reply@happyshop.vn>",
                RECAPTCHA_ENABLED: "true",
                RECAPTCHA_SECRET_KEY: "production-recaptcha-secret",
                RECAPTCHA_ALLOWED_HOSTNAMES: "shop.example.com",
                EMAIL_VERIFICATION_ENABLED: "false",
            })
        ).toThrow(/EMAIL_VERIFICATION_ENABLED must be true in production/);
    });

    it("requires an explicit reCAPTCHA hostname allowlist in production", () => {
        expect(() =>
            parseEnv({
                NODE_ENV: "production",
                JWT_SECRET: "a-secure-production-secret-of-32-plus-chars",
                VNP_TMN_CODE: "merchant",
                VNP_HASH_SECRET: "payment-secret",
                PAYMENT_WEBHOOK_SECRET: "webhook-secret",
                RESEND_API_KEY: "re_test_key_123",
                OTP_HMAC_SECRET: "strong-production-secret-min-16-bytes",
                EMAIL_PROVIDER: "resend",
                EMAIL_FROM: "HappyShop <no-reply@happyshop.vn>",
                RECAPTCHA_ENABLED: "true",
                RECAPTCHA_SECRET_KEY: "production-recaptcha-secret",
                RECAPTCHA_ALLOWED_HOSTNAMES: "",
            })
        ).toThrow(/RECAPTCHA_ALLOWED_HOSTNAMES must be set in production/);
    });

    it("rejects the development JWT secret in production", () => {
        expect(() => parseEnv({ NODE_ENV: "production" })).toThrow(
            /JWT_SECRET must be a random secret of at least 32 characters in production/
        );
    });

    it("rejects a short JWT secret in production", () => {
        expect(() => parseEnv({ NODE_ENV: "production", JWT_SECRET: "too-short-secret" })).toThrow(
            /JWT_SECRET must be a random secret of at least 32 characters in production/
        );
    });

    it("takes the VNPay merchant of the platform whole or not at all", () => {
        for (const half of [{ VNP_TMN_CODE: "merchant" }, { VNP_HASH_SECRET: "payment-secret" }]) {
            expect(() => parseEnv(half)).toThrow(/Set both VNP_TMN_CODE and VNP_HASH_SECRET, or neither/);
        }
        expect(parseEnv({}).VNP_TMN_CODE).toBe("");
    });

    it("stops at start when the key for the secrets of shops is broken", () => {
        const key = Buffer.alloc(32, 7).toString("base64");
        expect(parseEnv({ PAYMENT_CONFIG_KEY: `${key},${key}` }).PAYMENT_CONFIG_KEY).toBe(`${key},${key}`);
        expect(() => parseEnv({ PAYMENT_CONFIG_KEY: "too-short" })).toThrow(/32 bytes/);
    });

    it("rejects an unsigned payment webhook configuration in production", () => {
        expect(() =>
            parseEnv({
                NODE_ENV: "production",
                JWT_SECRET: "a-secure-production-secret-of-32-plus-chars",
                VNP_TMN_CODE: "merchant",
                VNP_HASH_SECRET: "payment-secret",
            })
        ).toThrow(/PAYMENT_WEBHOOK_SECRET must be set in production/);
    });

    it("rejects missing RESEND_API_KEY in production when provider is resend", () => {
        expect(() =>
            parseEnv({
                NODE_ENV: "production",
                JWT_SECRET: "a-secure-production-secret-of-32-plus-chars",
                VNP_TMN_CODE: "merchant",
                VNP_HASH_SECRET: "payment-secret",
                PAYMENT_WEBHOOK_SECRET: "webhook-secret",
                EMAIL_PROVIDER: "resend",
                RESEND_API_KEY: "",
            })
        ).toThrow(/RESEND_API_KEY must be set in production/);
    });

    it("rejects dev OTP_HMAC_SECRET in production", () => {
        expect(() =>
            parseEnv({
                NODE_ENV: "production",
                JWT_SECRET: "a-secure-production-secret-of-32-plus-chars",
                VNP_TMN_CODE: "merchant",
                VNP_HASH_SECRET: "payment-secret",
                PAYMENT_WEBHOOK_SECRET: "webhook-secret",
                RESEND_API_KEY: "re_test_key_123",
                EMAIL_FROM: "HappyShop <no-reply@happyshop.vn>",
                OTP_HMAC_SECRET: "dev-otp-hmac-secret-min-16-bytes",
            })
        ).toThrow(/OTP_HMAC_SECRET must be set with a strong secret in production/);
    });

    it("rejects default or missing EMAIL_FROM in production when provider is resend", () => {
        expect(() =>
            parseEnv({
                NODE_ENV: "production",
                JWT_SECRET: "a-secure-production-secret-of-32-plus-chars",
                VNP_TMN_CODE: "merchant",
                VNP_HASH_SECRET: "payment-secret",
                PAYMENT_WEBHOOK_SECRET: "webhook-secret",
                RESEND_API_KEY: "re_test_key_123",
                OTP_HMAC_SECRET: "strong-production-secret-min-16-bytes",
                EMAIL_PROVIDER: "resend",
                EMAIL_FROM: "HappyShop <onboarding@resend.dev>",
            })
        ).toThrow(/EMAIL_FROM must be configured with a production sender address/);
    });

    it("accepts fully configured production environment", () => {
        const result = parseEnv({
            NODE_ENV: "production",
            JWT_SECRET: "a-secure-production-secret-of-32-plus-chars",
            VNP_TMN_CODE: "merchant",
            VNP_HASH_SECRET: "payment-secret",
            PAYMENT_WEBHOOK_SECRET: "webhook-secret",
            RESEND_API_KEY: "re_test_key_123",
            OTP_HMAC_SECRET: "strong-production-secret-min-16-bytes",
            EMAIL_PROVIDER: "resend",
            EMAIL_FROM: "HappyShop <no-reply@happyshop.vn>",
            RECAPTCHA_ENABLED: "true",
            RECAPTCHA_SECRET_KEY: "production-recaptcha-secret",
            RECAPTCHA_ALLOWED_HOSTNAMES: "shop.example.com",
        });
        expect(result.EMAIL_FROM).toBe("HappyShop <no-reply@happyshop.vn>");
        expect(result.RESEND_API_KEY).toBe("re_test_key_123");
    });
});
