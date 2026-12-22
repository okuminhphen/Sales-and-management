import crypto from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { QueryTypes, Sequelize } from "sequelize";
import { env } from "../../src/config/env.js";
import { createSalesV2Persistence } from "../../src/database/v2/models.js";
import { runV2Migrations } from "../../src/database/v2/migrate.js";
import { seedV2Database } from "../../src/database/v2/seed.js";
import {
    CustomerAuthV2Service,
    bcryptPasswordHasher,
    type VerificationTokenGateway,
} from "../../src/modules/identity-access/application/customer-auth-v2.service.js";
import { canAccessBranch } from "../../src/modules/identity-access/application/access-context.js";
import { SequelizeCustomerAuthV2Repository } from "../../src/modules/identity-access/persistence/customer-auth-v2.repository.js";
import { SequelizeV2AccessContextRepository } from "../../src/modules/identity-access/persistence/v2-access-context.repository.js";

/** Fixtures without a shop land in happyshop, the first shop of every database. */
const happyshop = { storeId: "1" };

const runDatabaseV2Tests = process.env.RUN_DATABASE_V2_TESTS === "true";
const superAdmin = {
    email: "database-v2-access-context-admin@example.test",
    password: "test-only-access-context-seed-password",
};

const verificationGateway: VerificationTokenGateway = {
    claim: async () => ({ success: true }),
    release: async () => true,
    finalize: async () => true,
};

describe.skipIf(!runDatabaseV2Tests)("Database V2 access context on PostgreSQL", () => {
    let sequelize: Sequelize;

    beforeAll(async () => {
        if (!env.V2_MIGRATIONS_TARGET_DATABASE?.endsWith("_test")) {
            throw new Error("Database V2 tests require an explicit _test database.");
        }
        await runV2Migrations("up");
        sequelize = new Sequelize(env.V2_MIGRATIONS_TARGET_DATABASE, env.DATABASE_USER, env.DATABASE_PASSWORD, {
            host: env.DATABASE_HOST,
            port: env.DATABASE_PORT,
            dialect: "postgres",
            logging: false,
        });
        await sequelize.authenticate();
        await seedV2Database(sequelize, superAdmin);
    });

    afterAll(async () => {
        await sequelize?.close();
    });

    it("derives active customer and SUPER_ADMIN grants from V2 tables rather than trusting token roles", async () => {
        const persistence = createSalesV2Persistence(sequelize);
        const customerAuth = new CustomerAuthV2Service({
            repository: new SequelizeCustomerAuthV2Repository(persistence),
            verificationGateway,
            passwordHasher: bcryptPasswordHasher,
        });
        const unique = crypto.randomUUID();
        const registration = await customerAuth.register(happyshop, {
            email: `access-context-${unique}@example.test`,
            phone: `08${unique.replace(/\D/g, "").slice(0, 8)}`,
            username: `access-${unique.slice(0, 8)}`,
            password: "customer-password-123",
            emailVerificationToken: crypto.randomUUID(),
        });
        expect(registration.kind).toBe("registered");
        if (registration.kind !== "registered") return;

        const contexts = new SequelizeV2AccessContextRepository(persistence);
        const customerContext = await contexts.findActiveByAccountId(registration.accountId);
        const superAdminRows = await sequelize.query<{ id: string }>(
            "SELECT id FROM accounts WHERE email = ?",
            { replacements: [superAdmin.email], type: QueryTypes.SELECT },
        );
        const superAdminContext = await contexts.findActiveByAccountId(superAdminRows[0]!.id);

        expect(customerContext).toMatchObject({
            accountId: registration.accountId,
            storeId: "1",
            customerId: registration.customerId,
            employeeId: null,
            grants: [{
                roleCode: "CUSTOMER",
                scope: { type: "global" },
                permissions: [],
            }],
        });
        expect(canAccessBranch(customerContext!, "9007199254740995", "order.read.branch")).toBe(false);
        expect(superAdminContext?.grants).toContainEqual(expect.objectContaining({
            roleCode: "SUPER_ADMIN",
            scope: { type: "global" },
        }));
        expect(canAccessBranch(superAdminContext!, "9007199254740995", "order.manage.global")).toBe(true);
    });

    it("does not retain internal privileges without an active employee, or customer grants without an active customer", async () => {
        const persistence = createSalesV2Persistence(sequelize);
        const contexts = new SequelizeV2AccessContextRepository(persistence);
        const unique = crypto.randomUUID();
        const registration = await new SequelizeCustomerAuthV2Repository(persistence).registerVerifiedCustomer(happyshop, {
            email: `revoked-${unique}@example.test`, username: `revoke-${unique.slice(0, 8)}`,
            phone: "0900000000", passwordHash: "unused-test-hash",
        });
        if (registration.kind !== "created") throw new Error("Could not create authorization fixture");
        await sequelize.query(`INSERT INTO account_roles
            (account_id, role_id, scope_type, scope_key, branch_id, assigned_at)
            SELECT ?, id, 'global', 'GLOBAL', NULL, statement_timestamp() FROM roles WHERE code = 'BRANCH_MANAGER'`,
        { replacements: [registration.accountId] });
        expect((await contexts.findActiveByAccountId(registration.accountId))?.grants.map((grant) => grant.roleCode))
            .toEqual(["CUSTOMER"]);
        await sequelize.query("UPDATE customers SET status = 'inactive' WHERE id = ?", { replacements: [registration.customerId] });
        expect(await contexts.findActiveByAccountId(registration.accountId)).toBeNull();
    });
});
