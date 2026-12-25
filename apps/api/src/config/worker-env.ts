import { z } from "zod";
import { isSecretKeyList } from "../security/secret-box.js";
import { databaseEnvSchema } from "./database-env.js";

/** The secret the AI service checks on its private routes. */
export const usableServiceToken = (token: string, nodeEnv: string): boolean => token.trim().length >= (nodeEnv === "production" ? 32 : 1);

const flags = {
    outbox: "V2_OUTBOX_PUBLISHER_ENABLED", expiry: "V2_INVENTORY_RESERVATION_EXPIRY_ENABLED", assistant: "STORE_ASSISTANT_ENABLED",
    reconcile: "PAYMENT_RECONCILE_ENABLED",
} as const;
const needs = { outbox: ["RABBITMQ_URL"], expiry: [], assistant: ["AI_SERVICE_URL"], reconcile: ["PAYMENT_CONFIG_KEY", "VNP_API_URL"] } as const;

export const parseWorkerEnv = (source: NodeJS.ProcessEnv, kind: keyof typeof flags) => {
    const schema = databaseEnvSchema.extend({
        RABBITMQ_URL: z.string().url().default("amqp://sales_app:local-rabbitmq-password-change-me@localhost:5672/sales_dev"),
        OUTBOX_BATCH_SIZE: z.coerce.number().int().min(1).max(500).default(100),
        V2_OUTBOX_PUBLISHER_ENABLED: z.enum(["true", "false"]).default("false"),
        V2_INVENTORY_RESERVATION_EXPIRY_ENABLED: z.enum(["true", "false"]).default("false"),
        STORE_ASSISTANT_ENABLED: z.enum(["true", "false"]).default("false"),
        AI_SERVICE_URL: z.string().url().default("http://localhost:8000"),
        AI_INTERNAL_TOKEN: z.string().default(""),
        PAYMENT_RECONCILE_ENABLED: z.enum(["true", "false"]).default("false"),
        PAYMENT_CONFIG_KEY: z.string().default("").refine(isSecretKeyList, "Every key must be 32 bytes, written in base64"),
        VNP_API_URL: z.url().default("https://sandbox.vnpayment.vn/merchant_webapi/api/transaction"),
        VNP_TMN_CODE: z.string().default(""),
        VNP_HASH_SECRET: z.string().default(""),
    }).superRefine((value, context) => {
        const flag = flags[kind];
        if (value[flag] !== "true") context.addIssue({ code: "custom", path: [flag], message: "Worker requires explicit opt-in after V2 cutover." });
        if (kind === "assistant" && !usableServiceToken(value.AI_INTERNAL_TOKEN, value.NODE_ENV)) {
            context.addIssue({ code: "custom", path: ["AI_INTERNAL_TOKEN"], message: "The AI service token is missing or too short." });
        }
        if (value.NODE_ENV === "production") {
            if (kind === "reconcile" && !value.VNP_API_URL.startsWith("https://")) {
                context.addIssue({ code: "custom", path: ["VNP_API_URL"], message: "VNP_API_URL must use HTTPS in production." });
            }
            const required = ["DATABASE_HOST", "DATABASE_NAME", "DATABASE_USER", "DATABASE_PASSWORD",
                ...needs[kind]];
            for (const field of required) {
                if (!source[field]?.trim()) context.addIssue({ code: "custom", path: [field], message: "Explicit production worker configuration is required." });
            }
        }
    });
    return schema.parse(source);
};
