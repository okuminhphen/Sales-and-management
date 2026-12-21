import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Sequelize } from "sequelize";
import { env } from "../../config/env.js";
import { createV2Sequelize } from "./connection.js";
import {
    LOCAL_V2_CUTOVER_DATABASE,
    assertApprovedLocalV2CutoverTarget,
} from "./target-guard.js";
import { runApprovedLocalV2CutoverMigrations } from "./migrate.js";
import { seedV2Database, validateV2SuperAdminCredentials } from "./seed.js";

type SchemaManifest = { schemaFile: string; sha256: string };
const repositoryRoot = fileURLToPath(new URL("../../../../../", import.meta.url));

const loadApprovedSchema = (): { schemaFile: string; schemaSource: string; expectedChecksum: string } => {
    const manifest = JSON.parse(
        readFileSync(path.join(repositoryRoot, "docs/database-v2/schema-manifest.json"), "utf8"),
    ) as SchemaManifest;
    return {
        schemaFile: manifest.schemaFile,
        schemaSource: readFileSync(path.join(repositoryRoot, manifest.schemaFile), "utf8"),
        expectedChecksum: manifest.sha256,
    };
};

// DROP/CREATE DATABASE cannot run inside the target database: use the maintenance database.
const createServerConnection = (): Sequelize => new Sequelize({
    dialect: "postgres",
    database: "postgres",
    host: env.DATABASE_HOST,
    port: env.DATABASE_PORT,
    username: env.DATABASE_USER,
    password: env.DATABASE_PASSWORD,
    timezone: "+00:00",
    logging: false,
});

const createTargetConnection = (): Sequelize => createV2Sequelize(LOCAL_V2_CUTOVER_DATABASE);

export const runApprovedLocalV2Cutover = async (): Promise<void> => {
    const schema = loadApprovedSchema();
    const credentials = validateV2SuperAdminCredentials({
        email: env.SUPER_ADMIN_EMAIL ?? "",
        password: env.SUPER_ADMIN_PASSWORD ?? "",
    });
    assertApprovedLocalV2CutoverTarget({
        enabled: env.V2_MIGRATIONS_ENABLED,
        nodeEnvironment: env.NODE_ENV,
        targetDatabase: env.V2_MIGRATIONS_TARGET_DATABASE,
        configuredDatabase: env.DATABASE_NAME,
        confirmation: env.V2_LOCAL_CUTOVER_CONFIRM,
        ...schema,
    });

    const server = createServerConnection();
    try {
        await server.authenticate();
        await server.query(`DROP DATABASE IF EXISTS "${LOCAL_V2_CUTOVER_DATABASE}" WITH (FORCE)`);
        // Inherits the cluster ICU locale (vi-VN in compose); uniqueness never relies on collation.
        await server.query(`CREATE DATABASE "${LOCAL_V2_CUTOVER_DATABASE}" ENCODING 'UTF8'`);
    } finally {
        await server.close();
    }

    await runApprovedLocalV2CutoverMigrations("up");
    const target = createTargetConnection();
    try {
        await target.authenticate();
        await seedV2Database(target, credentials);
    } finally {
        await target.close();
    }
};

const currentFile = fileURLToPath(import.meta.url);
if (process.argv[1] && process.argv[1] === currentFile) {
    runApprovedLocalV2Cutover().catch((error: unknown) => {
        console.error(error);
        process.exitCode = 1;
    });
}
