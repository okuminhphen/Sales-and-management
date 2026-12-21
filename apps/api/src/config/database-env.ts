import { z } from "zod";
import { runtimeEnvSchema } from "./runtime-env.js";

export const databaseEnvSchema = runtimeEnvSchema.extend({
    DATABASE_HOST: z.string().min(1).default("localhost"),
    DATABASE_PORT: z.coerce.number().int().min(1).max(65535).default(5432),
    DATABASE_NAME: z.string().min(1).default("sale_and_managements_db"),
    DATABASE_USER: z.string().min(1).default("postgres"),
    DATABASE_PASSWORD: z.string().default(""),
});
export type DatabaseEnv = z.infer<typeof databaseEnvSchema>;
export const databaseEnv = databaseEnvSchema.parse(process.env);
