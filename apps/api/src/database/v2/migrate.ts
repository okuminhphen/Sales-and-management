import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
    DataTypes,
    QueryTypes,
    Sequelize,
    type QueryInterface,
} from "sequelize";
import {
    Umzug,
    type MigrationParams,
    type UmzugStorage,
} from "umzug";
import { env } from "../../config/env.js";
import { createV2Sequelize } from "./connection.js";
import {
    assertExecutedMigrationChecksums,
    assertMigrationSources,
} from "./migration-integrity.js";
import {
    APPROVED_V2_SCHEMA_FILE,
    assertApprovedLocalV2CutoverTarget,
    assertConfiguredV2MigrationTarget,
    assertRehearsalCopy,
    assertV2MigrationTarget,
    type LocalV2CutoverTarget,
    type V2MigrationTarget,
} from "./target-guard.js";

const V2_MIGRATION_METADATA_TABLE = "database_v2_migrations";
const currentFile = fileURLToPath(import.meta.url);
const repositoryRoot = fileURLToPath(new URL("../../../../../", import.meta.url));
const runtimeExtension = path.extname(currentFile);
const migrationsDirectory = path.join(
    path.dirname(currentFile),
    "migrations",
);

type SchemaManifest = {
    schemaRevision: number;
    schemaFile: string;
    sha256: string;
};

type V2MigrationModule = {
    up: (
        queryInterface: QueryInterface,
        sequelizeLibrary: typeof Sequelize,
    ) => Promise<void>;
    down?: (
        queryInterface: QueryInterface,
        sequelizeLibrary: typeof Sequelize,
    ) => Promise<void>;
};

type ExecutedMigrationRow = {
    name: string;
    checksum: string;
};

const readSchemaManifest = (): SchemaManifest => {
    const manifestPath = path.join(
        repositoryRoot,
        "docs/database-v2/schema-manifest.json",
    );
    const parsed: unknown = JSON.parse(readFileSync(manifestPath, "utf8"));

    if (
        !parsed ||
        typeof parsed !== "object" ||
        typeof (parsed as SchemaManifest).schemaRevision !== "number" ||
        typeof (parsed as SchemaManifest).schemaFile !== "string" ||
        typeof (parsed as SchemaManifest).sha256 !== "string"
    ) {
        throw new Error("Database V2 schema manifest is invalid.");
    }

    return parsed as SchemaManifest;
};

const loadV2MigrationTarget = (manifest: SchemaManifest, rehearsalCopy?: string): V2MigrationTarget => {
    const schemaSource = readFileSync(
        path.join(repositoryRoot, APPROVED_V2_SCHEMA_FILE),
        "utf8",
    );

    return {
        // The rehearsal made the copy a moment ago, so it needs no confirmation in the environment.
        enabled: rehearsalCopy !== undefined || env.V2_MIGRATIONS_ENABLED,
        nodeEnvironment: env.NODE_ENV,
        targetDatabase: rehearsalCopy ?? env.V2_MIGRATIONS_TARGET_DATABASE,
        schemaFile: manifest.schemaFile,
        schemaSource,
        expectedChecksum: manifest.sha256,
    };
};

const loadMigrationChecksums = (schemaRevision: number): ReadonlyMap<string, string> => {
    const manifestPath = path.join(repositoryRoot, "docs/database-v2/migration-manifest.json");
    const manifest: unknown = JSON.parse(readFileSync(manifestPath, "utf8"));
    const sourceDirectory = path.join(
        repositoryRoot,
        "apps/api/src/database/v2/migrations",
    );
    const sources = new Map(
        readdirSync(sourceDirectory, { withFileTypes: true })
            .filter((entry) => entry.isFile() && entry.name.endsWith(".ts"))
            .map((entry) => [
                path.parse(entry.name).name,
                readFileSync(path.join(sourceDirectory, entry.name), "utf8"),
            ]),
    );
    return assertMigrationSources(manifest, sources, schemaRevision);
};

const assertV2MigrationMetadata = async (
    queryInterface: QueryInterface,
): Promise<void> => {
    const tableExists = await queryInterface.tableExists(
        V2_MIGRATION_METADATA_TABLE,
    );

    if (!tableExists) {
        await queryInterface.createTable(
            V2_MIGRATION_METADATA_TABLE,
            {
                name: {
                    type: DataTypes.STRING(191),
                    allowNull: false,
                    primaryKey: true,
                },
                executed_at: {
                    type: DataTypes.DATE(3),
                    allowNull: false,
                },
                checksum: {
                    type: DataTypes.CHAR(64),
                    allowNull: false,
                },
            },
            {
                engine: "InnoDB",
                charset: "utf8mb4",
                collate: "utf8mb4_unicode_ci",
            },
        );
    }

    const columns = await queryInterface.describeTable(
        V2_MIGRATION_METADATA_TABLE,
    );
    const nameColumn = columns.name;
    const executedAtColumn = columns.executed_at;
    const checksumColumn = columns.checksum;

    if (
        !nameColumn ||
        !nameColumn.primaryKey ||
        !executedAtColumn ||
        executedAtColumn.allowNull ||
        !checksumColumn ||
        checksumColumn.allowNull
    ) {
        throw new Error(
            "Database V2 migration metadata has an unexpected table structure.",
        );
    }
};

class DatabaseV2MigrationStorage implements UmzugStorage<QueryInterface> {
    public constructor(
        private readonly sequelize: Sequelize,
        private readonly checksums: ReadonlyMap<string, string>,
    ) {}

    public async executed(): Promise<string[]> {
        const rows = await this.sequelize.query<ExecutedMigrationRow>(
            `SELECT "name", "checksum" FROM "${V2_MIGRATION_METADATA_TABLE}" ORDER BY "name" ASC`,
            { type: QueryTypes.SELECT },
        );

        return assertExecutedMigrationChecksums(rows, this.checksums);
    }

    public async logMigration({ name }: MigrationParams<QueryInterface>): Promise<void> {
        const checksum = this.checksums.get(name);
        if (!checksum) {
            throw new Error("Database V2 refuses to record an unapproved migration: " + name + ".");
        }
        await this.sequelize.query(
            `INSERT INTO "${V2_MIGRATION_METADATA_TABLE}" ("name", "executed_at", "checksum") VALUES (?, statement_timestamp(), ?)`,
            { replacements: [name, checksum], type: QueryTypes.INSERT },
        );
    }

    public async unlogMigration({ name }: MigrationParams<QueryInterface>): Promise<void> {
        await this.sequelize.query(
            `DELETE FROM "${V2_MIGRATION_METADATA_TABLE}" WHERE "name" = ?`,
            { replacements: [name], type: QueryTypes.DELETE },
        );
    }
}

const loadMigrations = (checksums: ReadonlyMap<string, string>) => {
    if (!runtimeExtension || !existsSync(migrationsDirectory)) {
        throw new Error("Database V2 runtime migration directory is missing.");
    }

    const migrationFileNames = readdirSync(migrationsDirectory, { withFileTypes: true })
        .filter((entry) => entry.isFile() && path.extname(entry.name) === runtimeExtension)
        .map((entry) => path.join(migrationsDirectory, entry.name))
        .sort((left, right) => path.basename(left).localeCompare(path.basename(right)));

    const runtimeNames = migrationFileNames.map((fileName) => path.parse(fileName).name);
    if (
        runtimeNames.length !== checksums.size ||
        new Set(runtimeNames).size !== checksums.size || runtimeNames.some((name) => !checksums.has(name))
    ) {
        throw new Error("Database V2 runtime migration inventory mismatch.");
    }

    return migrationFileNames.map((migrationPath) => {
        const fileName = path.basename(migrationPath);
        const load = async (): Promise<V2MigrationModule> => {
            const loaded = await import(pathToFileURL(migrationPath).href);
            return loaded.default as V2MigrationModule;
        };

        return {
            name: path.parse(fileName).name,
            path: migrationPath,
            up: async ({ context }: { context: QueryInterface }) =>
                (await load()).up(context, Sequelize),
            down: async ({ context }: { context: QueryInterface }) => {
                const migration = await load();
                if (!migration.down) {
                    throw new Error(`Database V2 migration ${fileName} has no down handler.`);
                }
                await migration.down(context, Sequelize);
            },
        };
    });
};

export const runV2Migrations = async (
    command: "status" | "up",
    validateTarget: (target: V2MigrationTarget) => void = assertV2MigrationTarget,
    rehearsalCopy?: string,
): Promise<string[]> => {
    const schemaManifest = readSchemaManifest();
    const target = loadV2MigrationTarget(schemaManifest, rehearsalCopy);
    validateTarget(target);
    const checksums = loadMigrationChecksums(schemaManifest.schemaRevision);

    const sequelize = createV2Sequelize(target.targetDatabase!.trim());
    const queryInterface = sequelize.getQueryInterface();
    const migrator = new Umzug<QueryInterface>({
        migrations: loadMigrations(checksums),
        context: queryInterface,
        storage: new DatabaseV2MigrationStorage(sequelize, checksums),
        logger: undefined,
    });

    try {
        await sequelize.authenticate();
        await assertV2MigrationMetadata(queryInterface);

        if (command === "up") {
            return (await migrator.up()).map((migration) => migration.name);
        }

        const [executed, pending] = await Promise.all([
            migrator.executed(),
            migrator.pending(),
        ]);
        console.table({
            executed: executed.map((migration) => migration.name),
            pending: pending.map((migration) => migration.name),
        });
        return [];
    } finally {
        await sequelize.close();
    }
};

export const runApprovedLocalV2CutoverMigrations = async (
    command: "status" | "up",
): Promise<string[]> => runV2Migrations(command, (target) => {
    assertApprovedLocalV2CutoverTarget({
        ...target,
        configuredDatabase: env.DATABASE_NAME,
        confirmation: env.V2_LOCAL_CUTOVER_CONFIRM,
    } satisfies LocalV2CutoverTarget);
});

export const runConfiguredV2Migrations = async (
    command: "status" | "up",
): Promise<string[]> => runV2Migrations(command, (target) => {
    assertConfiguredV2MigrationTarget({
        ...target,
        configuredDatabase: env.DATABASE_NAME,
    });
});

/** Upgrades the copy that a rehearsal restored, and names the migrations it needed. */
export const upgradeRehearsalCopy = (database: string): Promise<string[]> =>
    runV2Migrations("up", assertRehearsalCopy, database);

const runFromCli = async (): Promise<void> => {
    const command = process.argv[2] ?? "status";
    if (command !== "status" && command !== "up") {
        throw new Error("Database V2 migration command must be either status or up.");
    }

    await runConfiguredV2Migrations(command);
};

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(currentFile)) {
    runFromCli().catch((error: unknown) => {
        console.error(error);
        process.exitCode = 1;
    });
}
