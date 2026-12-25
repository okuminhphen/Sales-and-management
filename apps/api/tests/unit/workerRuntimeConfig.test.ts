import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const productionWorkerEnv = (): NodeJS.ProcessEnv => ({
    NODE_ENV: "production",
    DATABASE_HOST: "worker-db.internal",
    DATABASE_PORT: "3306",
    DATABASE_NAME: "sales_worker_test",
    DATABASE_USER: "worker_user",
    DATABASE_PASSWORD: "fixture-database-password",
    RABBITMQ_URL: "amqp://fixture:fixture@broker.internal:5672/worker_test",
    V2_OUTBOX_PUBLISHER_ENABLED: "true",
    V2_INVENTORY_RESERVATION_EXPIRY_ENABLED: "true",
    STORE_ASSISTANT_ENABLED: "true",
    AI_SERVICE_URL: "http://ai.internal:8000",
    PAYMENT_RECONCILE_ENABLED: "true",
    PAYMENT_CONFIG_KEY: Buffer.alloc(32, 7).toString("base64"),
    VNP_API_URL: "https://vnpay.internal/query",
    AI_INTERNAL_TOKEN: "fixture-service-token-of-32-chars-or-more",
});

// A dynamic path preserves RED feedback before this module is implemented.
const loadParser = async () => {
    const modulePath = "../../src/config/worker-env.js";
    return await import(modulePath) as {
        parseWorkerEnv: (source: NodeJS.ProcessEnv, kind: "outbox" | "expiry" | "assistant" | "reconcile") => Record<string, unknown>;
    };
};

describe("independently deployable worker environment", () => {
    it.each(["outbox", "expiry", "assistant", "reconcile"] as const)("accepts minimal production %s config without HTTP secrets", async (kind) => {
        const { parseWorkerEnv } = await loadParser();
        const result = parseWorkerEnv(productionWorkerEnv(), kind);
        expect(result).toMatchObject({
            NODE_ENV: "production",
            LOG_LEVEL: "info",
            DATABASE_HOST: "worker-db.internal",
            DATABASE_PORT: 3306,
            DATABASE_NAME: "sales_worker_test",
            DATABASE_USER: "worker_user",
            DATABASE_PASSWORD: "fixture-database-password",
        });
    });

    it.each([
        ["outbox", "V2_OUTBOX_PUBLISHER_ENABLED"],
        ["expiry", "V2_INVENTORY_RESERVATION_EXPIRY_ENABLED"],
        ["assistant", "STORE_ASSISTANT_ENABLED"],
        ["reconcile", "PAYMENT_RECONCILE_ENABLED"],
    ] as const)("fails closed unless the %s worker has its own explicit opt-in", async (kind, flag) => {
        const { parseWorkerEnv } = await loadParser();
        for (const value of [undefined, "false", "yes"]) {
            const source = { ...productionWorkerEnv(), [flag]: value };
            expect(() => parseWorkerEnv(source, kind)).toThrow();
        }
    });

    it.each(["DATABASE_HOST", "DATABASE_NAME", "DATABASE_USER", "DATABASE_PASSWORD"])(
        "requires an explicitly supplied production %s rather than a development default", async (field) => {
            const { parseWorkerEnv } = await loadParser();
            const source = productionWorkerEnv();
            delete source[field];
            expect(() => parseWorkerEnv(source, "outbox")).toThrow();
        },
    );

    it("requires a production broker only for the outbox publisher", async () => {
        const { parseWorkerEnv } = await loadParser();
        const source = productionWorkerEnv();
        delete source.RABBITMQ_URL;
        expect(() => parseWorkerEnv(source, "outbox")).toThrow();
        expect(() => parseWorkerEnv(source, "expiry")).not.toThrow();
    });

    it("requires the address and the token of the AI service only for the store assistant", async () => {
        const { parseWorkerEnv } = await loadParser();
        for (const field of ["AI_SERVICE_URL", "AI_INTERNAL_TOKEN"]) {
            const source = { ...productionWorkerEnv(), [field]: undefined };
            expect(() => parseWorkerEnv(source, "assistant")).toThrow(field);
            expect(() => parseWorkerEnv(source, "expiry")).not.toThrow();
        }
        expect(() => parseWorkerEnv({ ...productionWorkerEnv(), AI_INTERNAL_TOKEN: "short" }, "assistant")).toThrow("AI_INTERNAL_TOKEN");
    });

    it("requires the key of the shops and a safe address only for the reconciliation of payments", async () => {
        const { parseWorkerEnv } = await loadParser();
        for (const [field, value] of [["PAYMENT_CONFIG_KEY", undefined], ["PAYMENT_CONFIG_KEY", " "], ["VNP_API_URL", undefined], ["VNP_API_URL", "http://vnpay.internal/query"]] as const) {
            const source = { ...productionWorkerEnv(), [field]: value };
            expect(() => parseWorkerEnv(source, "reconcile"), `${field}=${value}`).toThrow(field);
        }
        expect(() => parseWorkerEnv({ ...productionWorkerEnv(), PAYMENT_CONFIG_KEY: undefined }, "expiry")).not.toThrow();
        expect(() => parseWorkerEnv({ ...productionWorkerEnv(), PAYMENT_CONFIG_KEY: "short" }, "reconcile")).toThrow("PAYMENT_CONFIG_KEY");
    });

    it("coerces and bounds the outbox batch size and DB port", async () => {
        const { parseWorkerEnv } = await loadParser();
        expect(parseWorkerEnv({ ...productionWorkerEnv(), OUTBOX_BATCH_SIZE: "20" }, "outbox").OUTBOX_BATCH_SIZE).toBe(20);
        for (const OUTBOX_BATCH_SIZE of ["0", "501", "no-number"]) {
            expect(() => parseWorkerEnv({ ...productionWorkerEnv(), OUTBOX_BATCH_SIZE }, "outbox")).toThrow();
        }
        for (const DATABASE_PORT of ["0", "65536", "no-number"]) {
            expect(() => parseWorkerEnv({ ...productionWorkerEnv(), DATABASE_PORT }, "expiry")).toThrow();
        }
    });

    it("imports worker database and logger dependencies without invoking HTTP production validation", () => {
        const apiRoot = fileURLToPath(new URL("../../", import.meta.url));
        const env = {
            ...process.env,
            ...productionWorkerEnv(),
            // Even dotenv must not supply HTTP credentials accidentally from the developer's .env.
            JWT_SECRET: "development-only-secret",
            RECAPTCHA_ENABLED: "false",
            RECAPTCHA_SECRET_KEY: "",
            EMAIL_VERIFICATION_ENABLED: "false",
            RESEND_API_KEY: "",
            OTP_HMAC_SECRET: "dev-otp-hmac-secret-min-16-bytes",
            VNP_TMN_CODE: "",
            VNP_HASH_SECRET: "",
            PAYMENT_WEBHOOK_SECRET: "",
        };
        const script = `
            await import('./src/database/v2/connection.ts');
            await import('./src/observability/logger.ts');
            const { parseWorkerEnv } = await import('./src/config/worker-env.ts');
            parseWorkerEnv(process.env, 'outbox');
            console.log('WORKER_IMPORT_BOUNDARY_OK');
        `;
        const result = spawnSync(process.execPath, ["--import", "tsx", "--input-type=module", "--eval", script], {
            cwd: apiRoot,
            env,
            encoding: "utf8",
            timeout: 20_000,
        });
        expect(result.error?.message).toBeUndefined();
        expect(result.status, result.stderr).toBe(0);
        expect(result.stdout).toContain("WORKER_IMPORT_BOUNDARY_OK");
    }, 30_000);
});
