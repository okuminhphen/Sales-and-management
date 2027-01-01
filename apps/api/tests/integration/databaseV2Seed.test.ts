import { randomUUID } from "node:crypto";
import { QueryTypes, Sequelize } from "sequelize";
import bcrypt from "bcryptjs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { env } from "../../src/config/env.js";
import { runV2Migrations } from "../../src/database/v2/migrate.js";
import {
    PAYMENT_METHOD_SEEDS,
    PERMISSION_SEEDS,
    ROLE_SEEDS,
    seedV2Database,
} from "../../src/database/v2/seed.js";
import { STAFF_ROLE_PERMISSIONS } from "../../src/modules/identity-access/application/access-context.js";

const runDatabaseV2Tests = process.env.RUN_DATABASE_V2_TESTS === "true";
const superAdmin = {
    email: randomUUID() + "@example.test",
    password: "test-only-seed-password-not-a-secret",
};
const credentials = Array.from({ length: 4 }, (_, index) => ({
    email: randomUUID() + "@example.test",
    password: `test-only-concurrent-seed-password-${index}`,
}));

type SeedAuditRow = {
    code: string;
    updatedAt: string;
};

const readSeedAuditState = async (sequelize: Sequelize): Promise<readonly (readonly SeedAuditRow[])[]> =>
    Promise.all([
        sequelize.query<SeedAuditRow>(
            "SELECT code, to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS.US') AS \"updatedAt\" FROM roles WHERE code IN (?) ORDER BY code",
            { replacements: [ROLE_SEEDS.map((role) => role.code)], type: QueryTypes.SELECT },
        ),
        sequelize.query<SeedAuditRow>(
            "SELECT code, to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS.US') AS \"updatedAt\" FROM permissions WHERE code IN (?) ORDER BY code",
            { replacements: [PERMISSION_SEEDS.map((permission) => permission.code)], type: QueryTypes.SELECT },
        ),
        sequelize.query<SeedAuditRow>(
            "SELECT code, to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS.US') AS \"updatedAt\" FROM payment_methods WHERE code IN (?) ORDER BY code",
            { replacements: [PAYMENT_METHOD_SEEDS.map((method) => method.code)], type: QueryTypes.SELECT },
        ),
    ]);

describe.skipIf(!runDatabaseV2Tests)("Database V2 seed on PostgreSQL", () => {
    let sequelize: Sequelize;

    beforeAll(async () => {
        if (!env.V2_MIGRATIONS_TARGET_DATABASE?.endsWith("_test")) {
            throw new Error("Database V2 tests require an explicit _test database.");
        }
        await runV2Migrations("up");
        sequelize = new Sequelize(
            env.V2_MIGRATIONS_TARGET_DATABASE,
            env.DATABASE_USER,
            env.DATABASE_PASSWORD,
            { host: env.DATABASE_HOST, port: env.DATABASE_PORT, dialect: "postgres", logging: false },
        );
        await sequelize.authenticate();
    });

    afterAll(async () => {
        if (!sequelize) return;
        const replacements = [[superAdmin.email, ...credentials.map(c => c.email)]];
        try {
            await sequelize.query("DELETE FROM account_roles WHERE scope_key = 'GLOBAL' AND account_id IN (SELECT id FROM accounts WHERE email IN (?))", { replacements });
            await sequelize.query("DELETE FROM accounts WHERE email IN (?)", { replacements });
        } finally { await sequelize.close(); }
    });

    it("is idempotent and gives SUPER_ADMIN every permission and each staff role exactly its own", async () => {
        await seedV2Database(sequelize, superAdmin);
        const firstPasswordHash = await sequelize.query<{ passwordHash: string }>(
            "SELECT password_hash AS \"passwordHash\" FROM accounts WHERE email = ?",
            { replacements: [superAdmin.email], type: QueryTypes.SELECT },
        );
        await Promise.all([
            sequelize.query("UPDATE roles SET updated_at = '2000-01-01 00:00:00' WHERE code IN (?)",
                { replacements: [ROLE_SEEDS.map((role) => role.code)] }),
            sequelize.query("UPDATE permissions SET updated_at = '2000-01-01 00:00:00' WHERE code IN (?)",
                { replacements: [PERMISSION_SEEDS.map((permission) => permission.code)] }),
            sequelize.query("UPDATE payment_methods SET updated_at = '2000-01-01 00:00:00' WHERE code IN (?)",
                { replacements: [PAYMENT_METHOD_SEEDS.map((method) => method.code)] }),
        ]);
        // A permission that a staff role should no longer hold.
        await sequelize.query(`INSERT INTO role_permissions (role_id, permission_id, created_at) SELECT r.id, p.id, statement_timestamp()
            FROM roles r, permissions p WHERE r.code = 'SALES_STAFF' AND p.code = 'employee.read.branch' ON CONFLICT DO NOTHING`);
        const firstSeedAuditState = await readSeedAuditState(sequelize);
        await seedV2Database(sequelize, superAdmin);

        const [roles, permissions, paymentMethods, accounts, assignments, grants, nonSuperAdminGrants] = await Promise.all([
            sequelize.query<{ total: number }>("SELECT COUNT(*)::int AS total FROM roles WHERE code IN (?)", {
                replacements: [ROLE_SEEDS.map((role) => role.code)], type: QueryTypes.SELECT,
            }),
            sequelize.query<{ total: number }>("SELECT COUNT(*)::int AS total FROM permissions WHERE code IN (?)", {
                replacements: [PERMISSION_SEEDS.map((permission) => permission.code)], type: QueryTypes.SELECT,
            }),
            sequelize.query<{ total: number }>("SELECT COUNT(*)::int AS total FROM payment_methods WHERE code IN (?)", {
                replacements: [PAYMENT_METHOD_SEEDS.map((method) => method.code)], type: QueryTypes.SELECT,
            }),
            sequelize.query<{ total: number; passwordHash: string; status: string }>("SELECT COUNT(*)::int AS total, MAX(password_hash) AS \"passwordHash\", MAX(status) AS status FROM accounts WHERE email = ?", {
                replacements: [superAdmin.email], type: QueryTypes.SELECT,
            }),
            sequelize.query<{ total: number }>(
                "SELECT COUNT(*)::int AS total FROM account_roles ar INNER JOIN accounts a ON a.id = ar.account_id INNER JOIN roles r ON r.id = ar.role_id WHERE a.email = ? AND r.code = 'SUPER_ADMIN' AND ar.scope_key = 'GLOBAL'",
                { replacements: [superAdmin.email], type: QueryTypes.SELECT },
            ),
            sequelize.query<{ total: number }>(
                "SELECT COUNT(*)::int AS total FROM role_permissions rp INNER JOIN roles r ON r.id = rp.role_id WHERE r.code = 'SUPER_ADMIN'",
                { type: QueryTypes.SELECT },
            ),
            sequelize.query<{ role: string; permission: string }>(
                "SELECT r.code AS role, p.code AS permission FROM role_permissions rp JOIN roles r ON r.id = rp.role_id JOIN permissions p ON p.id = rp.permission_id WHERE r.code IN (?)",
                { replacements: [ROLE_SEEDS.filter((role) => role.code !== "SUPER_ADMIN").map((role) => role.code)],
                    type: QueryTypes.SELECT },
            ),
        ]);

        expect(roles[0]?.total).toBe(ROLE_SEEDS.length);
        expect(permissions[0]?.total).toBe(PERMISSION_SEEDS.length);
        expect(paymentMethods[0]?.total).toBe(PAYMENT_METHOD_SEEDS.length);
        expect(accounts[0]?.total).toBe(1);
        expect(accounts[0]?.status).toBe("active");
        expect(accounts[0]?.passwordHash).toBe(firstPasswordHash[0]?.passwordHash);
        await expect(bcrypt.compare(superAdmin.password, accounts[0]?.passwordHash ?? "")).resolves.toBe(true);
        expect(assignments[0]?.total).toBe(1);
        expect(grants[0]?.total).toBe(PERMISSION_SEEDS.length);
        const baseline = Object.entries(STAFF_ROLE_PERMISSIONS).flatMap(([role, codes]) => codes.map((code) => `${role} ${code}`));
        expect(nonSuperAdminGrants.map(({ role, permission }) => `${role} ${permission}`).sort()).toEqual(baseline.sort());
        await expect(readSeedAuditState(sequelize)).resolves.toEqual(firstSeedAuditState);
    });

    it("tolerates concurrent idempotent seed attempts without leaking a PostgreSQL deadlock", async () => {
        await expect(Promise.all(credentials.map((credential) => seedV2Database(sequelize, credential))))
            .resolves.toHaveLength(credentials.length);

        const accounts = await sequelize.query<{ total: number }>(
            "SELECT COUNT(*)::int AS total FROM accounts WHERE email IN (?, ?, ?, ?)",
            { replacements: credentials.map((credential) => credential.email), type: QueryTypes.SELECT },
        );
        expect(accounts[0]?.total).toBe(credentials.length);
    });
});
