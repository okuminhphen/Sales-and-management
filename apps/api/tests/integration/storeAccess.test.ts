import { randomUUID } from "node:crypto";
import express from "express";
import { QueryTypes, type Sequelize } from "sequelize";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { env } from "../../src/config/env.js";
import { claimHappyShop } from "../../src/database/v2/claim-store.js";
import { createV2Sequelize } from "../../src/database/v2/connection.js";
import { runV2Migrations } from "../../src/database/v2/migrate.js";
import { createSalesV2Persistence } from "../../src/database/v2/models.js";
import type { V2Persistence } from "../../src/database/v2/persistence.js";
import { seedV2Database } from "../../src/database/v2/seed.js";
import { bcryptPasswordHasher } from "../../src/modules/identity-access/application/customer-auth-v2.service.js";
import { hasStorePermission } from "../../src/modules/identity-access/application/access-context.js";
import { SequelizeCustomerAuthV2Repository } from "../../src/modules/identity-access/persistence/customer-auth-v2.repository.js";
import { SequelizeV2AccessContextRepository } from "../../src/modules/identity-access/persistence/v2-access-context.repository.js";
import { StudioRepository } from "../../src/modules/stores/persistence/studio.repository.js";
import { createCatalogV2Router } from "../../src/routes/catalog-v2.js";
import { createIdentityV2Router } from "../../src/routes/identity-v2.js";

const suffix = randomUUID().replace(/-/g, "").slice(0, 12);
const password = "store-access-fixture-password-123";
const adminEmail = `store-access-admin-${suffix}@example.test`;
const owner = { email: `store-owner-${suffix}@example.test`, password };

describe.skipIf(process.env.RUN_DATABASE_V2_TESTS !== "true")("Access to one shop on PostgreSQL", () => {
    let db: Sequelize;
    let persistence: V2Persistence;
    let contexts: SequelizeV2AccessContextRepository;
    let app: express.Express;
    let happyshop: string;

    const rows = <T extends object>(sql: string, replacements: unknown[] = []) =>
        db.query<T>(sql, { type: QueryTypes.SELECT, replacements });
    const insert = async (table: string, values: Record<string, unknown>): Promise<string> => {
        const columns = Object.keys(values);
        const [row] = await rows<{ id: string }>(
            `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")}) RETURNING id`,
            Object.values(values));
        return row.id;
    };
    const stamps = { created_at: new Date(), updated_at: new Date() };
    const tag = () => randomUUID().slice(0, 13);

    /** Other suites expect an unclaimed happyshop, and this suite must be repeatable on one database. */
    const unclaim = async () => {
        await db.query("DELETE FROM storefronts WHERE store_id = ?", { replacements: [happyshop] });
        await db.query("DELETE FROM store_commands WHERE store_id = ?", { replacements: [happyshop] });
        await db.query("DELETE FROM storefront_revisions WHERE store_id = ?", { replacements: [happyshop] });
        await db.query("UPDATE stores SET owner_account_id = NULL WHERE id = ?", { replacements: [happyshop] });
    };
    /** A verified account that is also a happyshop customer, as created by the public registration. */
    const register = async () => {
        const name = `sa-${tag()}`;
        const phone = `09${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
        const result = await new SequelizeCustomerAuthV2Repository(persistence).registerVerifiedCustomer({ storeId: happyshop }, {
            email: `${name}@example.test`, username: name, phone, passwordHash: await bcryptPasswordHasher.hash(password),
        });
        if (result.kind !== "created") throw new Error("Fixture registration failed");
        return { ...result, email: `${name}@example.test`, phone };
    };
    const openShop = async (accountId: string) => (await new StudioRepository(persistence).create(
        accountId, randomUUID(), { name: "Nếp", slug: `sa-${tag()}`, industryCode: "furniture" })).storeId;
    /** Hires an account into one branch of a shop with a branch-scoped role. */
    const hire = async (storeId: string, accountId: string, roleCode = "INVENTORY_STAFF") => {
        const branch = await insert("branches", { store_id: storeId, code: tag().toUpperCase(), name: "Kho", address: "1 Test", ...stamps });
        const employee = await insert("employees", { store_id: storeId, account_id: accountId, branch_id: branch,
            code: tag().toUpperCase(), full_name: "An", ...stamps });
        const [role] = await rows<{ id: string }>("SELECT id FROM roles WHERE code = ?", [roleCode]);
        await insert("account_roles", { account_id: accountId, role_id: role.id, scope_type: "branch",
            scope_key: `BRANCH:${branch}`, store_id: storeId, branch_id: branch, assigned_at: new Date() });
        return { branch, employee };
    };
    const adminLogin = (username: string) => request(app).post("/api/v1/admin/login").send({ username, password });
    const bearer = async (username: string) => `Bearer ${(await adminLogin(username).expect(200)).body.DT.token}`;

    beforeAll(async () => {
        const target = env.V2_MIGRATIONS_TARGET_DATABASE;
        if (!target?.endsWith("_test")) throw new Error("Requires an isolated test database.");
        await runV2Migrations("up");
        db = createV2Sequelize(target);
        await seedV2Database(db, { email: adminEmail, password });
        persistence = createSalesV2Persistence(db);
        contexts = new SequelizeV2AccessContextRepository(persistence);
        [{ id: happyshop }] = await rows<{ id: string }>("SELECT id FROM stores WHERE slug = 'happyshop'");
        await unclaim();
        app = express();
        app.use(express.json());
        app.use("/api/v1", createIdentityV2Router({
            persistence, emailVerificationRequired: false, loginRateLimit: (_req, _res, next) => next(),
        }));
        app.use("/api/v1", createCatalogV2Router({ persistence, mediaProvider: {
            upload: async () => { throw new Error("unused"); }, remove: async () => undefined,
        } as never }));
    }, 30_000);
    afterAll(async () => {
        if (happyshop) await unclaim();
        await db?.close();
    });

    it("never hands happyshop to the platform admin or an unusable account", async () => {
        await expect(claimHappyShop(persistence, { email: adminEmail, password })).rejects.toThrow(/platform admin/i);
        const locked = await register();
        await db.query("UPDATE accounts SET status = 'locked' WHERE id = ?", { replacements: [locked.accountId] });
        await expect(claimHappyShop(persistence, { email: locked.email, password })).rejects.toThrow(/VERIFIED_ACCOUNT_REQUIRED/);
        await expect(claimHappyShop(persistence, { email: `new-${suffix}@example.test`, password: "short" }))
            .rejects.toThrow(/12 characters/);
        const [shop] = await rows("SELECT owner_account_id AS owner FROM stores WHERE id = ?", [happyshop]);
        expect(shop).toEqual({ owner: null });
        expect(await rows("SELECT id FROM accounts WHERE email = ?", [`new-${suffix}@example.test`])).toEqual([]);
    });

    it("gives happyshop one separate owner with an editable draft, once", async () => {
        const claimed = await claimHappyShop(persistence, owner);
        expect(claimed).toEqual({ storeId: happyshop, accountId: expect.any(String), accountCreated: true });
        const draft = await new StudioRepository(persistence).read(claimed.accountId, happyshop);
        expect(draft).toMatchObject({ slug: "happyshop", industryCode: "fashion", version: "1" });

        // The same account signs in where customers do, to reach the list of its shops.
        const customer = () => request(app).post("/api/v1/login").send({ emailOrPhone: owner.email, password });
        expect((await customer().expect(200)).body.DT).toMatchObject({ accountId: claimed.accountId, userRole: { name: "CUSTOMER" } });

        // Repeating the command changes nothing, not even the password.
        const [before] = await rows("SELECT password_hash FROM accounts WHERE id = ?", [claimed.accountId]);
        expect(await claimHappyShop(persistence, { ...owner, password: "another-password-123" }))
            .toEqual({ ...claimed, accountCreated: false });
        expect(await rows("SELECT password_hash FROM accounts WHERE id = ?", [claimed.accountId])).toEqual([before]);

        // Repeating the command also repairs an owner from before this role was given.
        await db.query("DELETE FROM account_roles WHERE account_id = ?", { replacements: [claimed.accountId] });
        await customer().expect(401);
        await claimHappyShop(persistence, owner);
        await customer().expect(200);

        const rival = `rival-${suffix}@example.test`;
        await expect(claimHappyShop(persistence, { email: rival, password })).rejects.toThrow(/already has an owner/i);
        expect(await rows("SELECT id FROM accounts WHERE email = ?", [rival])).toEqual([]);
    });

    it("lets the owner run the shop but not the platform", async () => {
        const login = await adminLogin(owner.email).expect(200);
        expect(login.body.DT).toMatchObject({ role: "STORE_OWNER", employeeId: null, roleGrants: expect.arrayContaining([
            { roleCode: "STORE_OWNER", scope: { type: "store", storeId: happyshop } }]) });
        expect(login.body.DT.roleGrants.map(({ roleCode }: { roleCode: string }) => roleCode).sort()).toEqual(["CUSTOMER", "STORE_OWNER"]);
        const token = `Bearer ${login.body.DT.token}`;
        await request(app).post("/api/v1/category/create").set("Authorization", token)
            .send({ name: `Áo ${tag()}` }).expect(200);
        const branch = await request(app).post("/api/v1/branch/create").set("Authorization", token)
            .send({ code: `B-${tag()}`.toUpperCase(), name: "Quận 1", address: "1 Test" }).expect(200);
        await request(app).post("/api/v1/employee/create").set("Authorization", token)
            .send({ branchId: branch.body.DT.id, code: `E-${tag()}`.toUpperCase(), fullName: "An" }).expect(200);

        // Roles and sizes are shared by every shop.
        await request(app).get("/api/v1/role/read").set("Authorization", token).expect(403);
        await request(app).post("/api/v1/size/create").set("Authorization", token)
            .send({ name: `S-${tag()}` }).expect(403);
        // The platform admin keeps the current back office until each module is converted.
        await request(app).get("/api/v1/role/read").set("Authorization", await bearer(adminEmail)).expect(200);
    });

    it("resolves one person separately as owner, staff and customer", async () => {
        const person = await register();
        const other = await register();
        const mine = await openShop(person.accountId);
        const theirs = await openShop(other.accountId);
        const { branch, employee } = await hire(theirs, person.accountId);

        const own = (await contexts.findActiveByAccountId(person.accountId, mine))!;
        expect(own).toMatchObject({ storeId: mine, customerId: null, employeeId: null,
            grants: [{ roleCode: "STORE_OWNER", scope: { type: "store", storeId: mine } }] });
        expect(hasStorePermission(own, "catalog.manage.global")).toBe(true);
        expect(hasStorePermission({ ...own, storeId: theirs }, "catalog.manage.global")).toBe(false);
        const staff = (await contexts.findActiveByAccountId(person.accountId, theirs))!;
        expect(staff).toMatchObject({ storeId: theirs, customerId: null, employeeId: employee,
            grants: [{ roleCode: "INVENTORY_STAFF", scope: { type: "branch", branchId: branch } }] });
        expect(staff.grants).toHaveLength(1);
        const buyer = (await contexts.findActiveByAccountId(person.accountId))!;
        expect(buyer).toMatchObject({ storeId: happyshop, customerId: person.customerId, employeeId: null });
        expect(buyer.grants.map((grant) => grant.roleCode)).toEqual(["CUSTOMER"]);

        // A shop where the person has no role, and one that does not exist.
        expect(await contexts.findActiveByAccountId(other.accountId, mine)).toBeNull();
        expect(await contexts.findActiveByAccountId(person.accountId, "9223372036854775807")).toBeNull();
        // The happyshop back office must not open for owners or staff of another shop.
        await adminLogin(person.email).expect(401);
        await adminLogin(other.email).expect(401);
        // The platform admin does not run other people's shops.
        const [admin] = await rows<{ id: string }>("SELECT id FROM accounts WHERE email = ?", [adminEmail]);
        expect(await contexts.findActiveByAccountId(admin.id, mine)).toBeNull();
    });

    it("applies revocation and ownership changes to the next request", async () => {
        const manager = await register();
        const { employee, branch } = await hire(happyshop, manager.accountId, "BRANCH_MANAGER");
        const staffToken = await bearer(manager.email);
        const grants = async (token: string) => (await request(app).get("/api/v1/profile")
            .set("Authorization", token).expect(200)).body.DT.roles.map((role: { roleCode: string }) => role.roleCode);
        expect(await grants(staffToken)).toEqual(["BRANCH_MANAGER", "CUSTOMER"]);
        await db.query("DELETE FROM account_roles WHERE account_id = ? AND branch_id = ?",
            { replacements: [manager.accountId, branch] });
        expect(await grants(staffToken)).toEqual(["CUSTOMER"]);
        await db.query("UPDATE employees SET status = 'inactive' WHERE id = ?", { replacements: [employee] });
        await adminLogin(manager.email).expect(401);

        const ownerToken = await bearer(owner.email);
        const successor = await register();
        const [current] = await rows<{ id: string }>("SELECT owner_account_id AS id FROM stores WHERE id = ?", [happyshop]);
        await db.query("UPDATE stores SET owner_account_id = ? WHERE id = ?", { replacements: [successor.accountId, happyshop] });
        await request(app).post("/api/v1/category/create").set("Authorization", ownerToken)
            .send({ name: `Áo ${tag()}` }).expect(403);
        // Like every former member of staff, the former owner is a customer and nothing more.
        expect(await grants(ownerToken)).toEqual(["CUSTOMER"]);
        await adminLogin(owner.email).expect(401);
        await db.query("UPDATE stores SET owner_account_id = ? WHERE id = ?", { replacements: [current.id, happyshop] });
    });

    it("signs a customer into happyshop even when the same account buys elsewhere", async () => {
        const buyer = await register();
        const elsewhere = await openShop((await register()).accountId);
        await insert("customers", { store_id: elsewhere, account_id: buyer.accountId, full_name: "Chi", phone: buyer.phone, ...stamps });
        for (const identifier of [buyer.phone, buyer.email]) {
            expect(await new SequelizeCustomerAuthV2Repository(persistence).findCredentialByEmailOrPhone({ storeId: happyshop }, identifier))
                .toMatchObject({ accountId: buyer.accountId, profile: { customerId: buyer.customerId } });
        }
    });

    it("lets another shop's staff be hired here, but still reviews stale roles of this shop", async () => {
        const person = await register();
        await hire(await openShop((await register()).accountId), person.accountId);
        const token = await bearer(owner.email);
        const branch = await insert("branches", { store_id: happyshop, code: tag().toUpperCase(), name: "Kho", address: "1 Test", ...stamps });
        const employee = await insert("employees", { store_id: happyshop, branch_id: branch, code: tag().toUpperCase(), full_name: "An", ...stamps });
        const link = () => request(app).put(`/api/v1/employee/${employee}/account`).set("Authorization", token)
            .send({ accountId: person.accountId });
        const [role] = await rows<{ id: string }>("SELECT id FROM roles WHERE code = 'BRANCH_MANAGER'");
        const stale = await insert("account_roles", { account_id: person.accountId, role_id: role.id, scope_type: "branch",
            scope_key: `BRANCH:${branch}`, store_id: happyshop, branch_id: branch, assigned_at: new Date() });
        await link().expect(409);
        await db.query("DELETE FROM account_roles WHERE id = ?", { replacements: [stale] });
        await link().expect(200);
    });
});
