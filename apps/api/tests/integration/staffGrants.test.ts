import { randomUUID } from "node:crypto";
import type { Express, RequestHandler } from "express";
import { QueryTypes, type Sequelize } from "sequelize";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { createV2Sequelize } from "../../src/database/v2/connection.js";
import { runV2Migrations } from "../../src/database/v2/migrate.js";
import { createSalesV2Persistence } from "../../src/database/v2/models.js";
import type { V2Persistence } from "../../src/database/v2/persistence.js";
import { seedV2Database } from "../../src/database/v2/seed.js";
import type { CatalogMediaProvider } from "../../src/modules/catalog/application/catalog-media-provider.js";
import type { V2AccessContext } from "../../src/modules/identity-access/application/access-context.js";
import { bcryptPasswordHasher } from "../../src/modules/identity-access/application/password-hasher.js";
import { SequelizeEmployeeAssignmentV2Repository } from "../../src/modules/identity-access/persistence/employee-assignment-v2.repository.js";
import { createApiV2Router } from "../../src/routes/api-v2.js";
import { signV2AccessToken } from "../../src/security/v2-access-token.js";
import { serializeEntityId } from "../../src/shared/contracts/database-scalars.js";
import { openTestBuyer, openTestShop, stockTestShop, type StockedShop } from "./support/testShop.js";

// The login limit needs Redis and has its own tests.
vi.mock("../../src/middlewares/rateLimit.js", () => {
    const pass: RequestHandler = (_request, _response, next) => next();
    return { rateLimit: () => pass, defaultClientIpKey: () => "test" };
});

type Side = { owner: V2AccessContext; shop: StockedShop; warehouse: string };
type Staff = { employee: string; account: string; email: string };
const password = "an-password-12345";
const unknown = "9223372036854775807";

describe.skipIf(process.env.RUN_DATABASE_V2_TESTS !== "true")("Owners of two shops granting staff roles on PostgreSQL", () => {
    let db: Sequelize;
    let persistence: V2Persistence;
    let app: Express;
    let size: string, passwordHash: string, adminId: string;
    let a: Side, b: Side;

    const rows = <T extends object>(sql: string, replacements: unknown[] = []) =>
        db.query<T>(sql, { type: QueryTypes.SELECT, replacements });
    const run = (sql: string, replacements: unknown[] = []) => db.query(sql, { replacements });
    const at = (storeId: string, path = "") => `/api/v1/stores/${storeId}${path}`;
    const bearer = (accountId: string) => `Bearer ${signV2AccessToken({ version: 2, accountId: serializeEntityId(accountId),
        customerId: null, employeeId: null, roleGrants: [{ roleCode: "CUSTOMER", scope: { type: "global" } }] })}`;
    /** Calls one shop as one account. */
    const by = (accountId: string, storeId: string) => {
        const authorize = (test: request.Test) => test.set("Authorization", bearer(accountId));
        return {
            get: (path: string) => authorize(request(app).get(at(storeId, path))),
            put: (path: string, body: object) => authorize(request(app).put(at(storeId, path))).send(body),
            post: (path: string, body: object = {}) => authorize(request(app).post(at(storeId, path))).send(body),
            delete: (path: string) => authorize(request(app).delete(at(storeId, path))),
        };
    };
    const minh = (side: Side) => by(side.owner.accountId, side.owner.storeId);
    const signIn = (storeId: string, email: string) =>
        request(app).post(at(storeId, "/admin/login")).send({ username: email, password });
    const grant = (side: Side, employee: string, roleCode: string, branchId = side.shop.outlet) =>
        minh(side).put(`/staff/${employee}/grants`, { grants: [{ roleCode, branchId }] });
    const stored = (account: string) => rows<{ id: string; storeId: string | null; role: string; scopeKey: string; by: string | null; at: Date }>(
        `SELECT ar.id, ar.store_id AS "storeId", r.code AS role, ar.scope_key AS "scopeKey", ar.assigned_by_account_id AS by, ar.assigned_at AS at
         FROM account_roles ar JOIN roles r ON r.id = ar.role_id WHERE ar.account_id = ? ORDER BY ar.store_id NULLS FIRST`, [account]);

    const register = async () => {
        const account = await openTestBuyer(persistence, passwordHash);
        const [{ email }] = await rows<{ email: string }>("SELECT email FROM accounts WHERE id = ?", [account]) as [{ email: string }];
        return { account, email };
    };
    const hire = async (side: Side): Promise<string> => (await minh(side).post("/employee/create",
        { branchId: side.shop.outlet, code: `NV-${randomUUID().slice(0, 8).toUpperCase()}`, fullName: "An" }).expect(200)).body.DT.id;
    /** Everything through the routes an owner has, starting from an account that has only signed up. */
    const employ = async (side: Side, person?: Omit<Staff, "employee">): Promise<Staff> => {
        const employee = await hire(side);
        const { account, email } = person ?? await register();
        await minh(side).put(`/employee/${employee}/account`, { email }).expect(200);
        return { employee, account, email };
    };

    beforeAll(async () => {
        const target = env.V2_MIGRATIONS_TARGET_DATABASE;
        if (!target?.endsWith("_test")) throw new Error("Requires an isolated test database.");
        await runV2Migrations("up");
        db = createV2Sequelize(target);
        persistence = createSalesV2Persistence(db);
        const adminEmail = `grants-admin-${randomUUID()}@example.test`;
        await seedV2Database(db, { email: adminEmail, password: "grants-admin-password" });
        adminId = (await rows<{ id: string }>("SELECT id FROM accounts WHERE email = ?", [adminEmail]))[0]!.id;
        size = (await rows<{ id: string }>(`INSERT INTO sizes (name, created_at, updated_at)
            VALUES (?, statement_timestamp(), statement_timestamp()) RETURNING id`, [`size-${randomUUID()}`]))[0]!.id;
        passwordHash = await bcryptPasswordHasher.hash(password);
        app = createApp({ apiRouter: createApiV2Router({ persistence, mediaProvider: {} as CatalogMediaProvider }) });
    }, 60_000);
    beforeEach(async () => {
        const suffix = randomUUID().slice(0, 8).toUpperCase();
        const open = async (): Promise<Side> => {
            const owner = await openTestShop(persistence);
            const shop = await stockTestShop(persistence, owner, { size, price: "100.0000", suffix });
            const warehouse = (await by(owner.accountId, owner.storeId).post("/branch/create",
                { code: `KHO-${suffix}`, name: "Kho", address: "2 Lê Lợi", type: "branch" }).expect(200)).body.DT.id;
            return { owner, shop, warehouse };
        };
        a = await open();
        b = await open();
    }, 30_000);
    afterAll(async () => db?.close());

    it("offers the staff roles and nothing else", async () => {
        const { employee, account } = await employ(a);
        const { body } = await minh(a).get(`/staff/${employee}/grants`).expect(200);
        expect(body.DT).toMatchObject({ employeeId: employee, accountId: account, branchId: a.shop.outlet, grants: [] });
        expect(body.DT.roles.map(({ code }: { code: string }) => code)).toEqual(["BRANCH_MANAGER", "SALES_STAFF", "INVENTORY_STAFF"]);
        for (const role of body.DT.roles) expect(role).toEqual({ code: role.code, name: expect.any(String), description: expect.any(String) });
    });

    it.each([
        { roleCode: "BRANCH_MANAGER", orders: true, moves: true },
        { roleCode: "SALES_STAFF", orders: true, moves: false },
        { roleCode: "INVENTORY_STAFF", orders: false, moves: true },
    ])("lets $roleCode sign in and do that work at one branch only", async ({ roleCode, orders, moves }) => {
        const an = await employ(a);
        await signIn(a.owner.storeId, an.email).expect(401);
        const { body } = await grant(a, an.employee, roleCode).expect(200);
        expect(body.DT.grants).toEqual([{ roleCode, branchId: a.shop.outlet }]);
        expect((await signIn(a.owner.storeId, an.email).expect(200)).body.DT).toMatchObject({ role: roleCode, employeeId: an.employee,
            roleGrants: expect.arrayContaining([{ roleCode, scope: { type: "branch", branchId: a.shop.outlet } }]) });

        const work = by(an.account, a.owner.storeId);
        await work.get("/branch/read").expect(200);
        await work.get(`/inventory/${a.shop.outlet}`).expect(200);
        await work.get(`/order/branch/${a.shop.outlet}`).expect(orders ? 200 : 403);
        await work.post(`/order/${unknown}/confirm`).expect(orders ? 404 : 403);
        await work.get(`/stock-requests/my/${a.shop.outlet}`).expect(moves ? 200 : 403);
        await work.get("/transfer-receipts").expect(moves ? 200 : 403);

        for (const path of [`/inventory/${a.warehouse}`, `/order/branch/${a.warehouse}`, `/stock-requests/my/${a.warehouse}`,
            "/order/read", "/admin/stock-requests/pending", "/role/read", `/employee/read/${a.shop.outlet}`, `/staff/${an.employee}/grants`]) {
            await work.get(path).expect(403);
        }
        for (const [path, body] of [["/category/create", { name: "Bàn" }],
            ["/branch/create", { code: "MOI", name: "Mới", address: "3 Lê Lợi", type: "branch" }],
            ["/employee/create", { branchId: a.shop.outlet, code: "NV-MOI", fullName: "Bình" }]] as const) {
            await work.post(path, body).expect(403);
        }
        // Nobody raises their own role.
        await work.put(`/staff/${an.employee}/grants`, { grants: [{ roleCode: "BRANCH_MANAGER", branchId: a.shop.outlet }] }).expect(403);
        for (const storeId of [b.owner.storeId, unknown]) await signIn(storeId, an.email).expect(401);
    });

    it("replaces the role, keeps an unchanged one as it was and records who gave it", async () => {
        const an = await employ(a);
        await grant(a, an.employee, "SALES_STAFF").expect(200);
        const [customer, first] = await stored(an.account);
        expect(customer).toMatchObject({ role: "CUSTOMER", storeId: null });
        expect(first).toMatchObject({ role: "SALES_STAFF", storeId: a.owner.storeId, scopeKey: `BRANCH:${a.shop.outlet}`, by: a.owner.accountId });
        await grant(a, an.employee, "SALES_STAFF").expect(200);
        expect(await stored(an.account)).toEqual([customer, first]);

        const work = by(an.account, a.owner.storeId);
        await work.get(`/order/branch/${a.shop.outlet}`).expect(200);
        await grant(a, an.employee, "INVENTORY_STAFF").expect(200);
        await work.get(`/order/branch/${a.shop.outlet}`).expect(403);
        await work.get("/transfer-receipts").expect(200);
        expect((await stored(an.account)).map(({ role }) => role)).toEqual(["CUSTOMER", "INVENTORY_STAFF"]);
    });

    it("settles two owners' windows saving at once on one role", async () => {
        const an = await employ(a);
        const answers = await Promise.all(["SALES_STAFF", "INVENTORY_STAFF", "SALES_STAFF", "BRANCH_MANAGER"].map((role) => grant(a, an.employee, role)));
        expect(answers.map(({ status }) => status)).toEqual([200, 200, 200, 200]);
        expect((await stored(an.account)).filter(({ storeId }) => storeId !== null)).toHaveLength(1);
    });

    it("waits for a change of the employee that is under way, and then sees its result", async () => {
        const an = await employ(a);
        let settled = false;
        const answer = await db.transaction(async (transaction) => {
            await db.query("UPDATE employees SET account_id = NULL WHERE id = ?", { replacements: [an.employee], transaction });
            const pending = grant(a, an.employee, "SALES_STAFF").then((response) => { settled = true; return response; });
            await vi.waitFor(async () => {
                const waiting = await rows("SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'");
                expect(settled || waiting.length > 0).toBe(true);
            }, { timeout: 5_000, interval: 20 });
            return { pending };
        });
        expect((await answer.pending).body.EM).toBe("account_not_linked");
        expect((await stored(an.account)).map(({ role }) => role)).toEqual(["CUSTOMER"]);
    });

    it("never leaves a role at the branch an employee is moving away from", async () => {
        const an = await employ(a);
        const places = [a.shop.outlet, a.warehouse];
        for (let turn = 0; turn < 8; turn += 1) {
            const [from, to] = [places[turn % 2]!, places[(turn + 1) % 2]!];
            const [given, moved] = await Promise.all([grant(a, an.employee, "SALES_STAFF", from),
                minh(a).put(`/employee/${an.employee}/transfer`, { branchId: to })]);
            expect(moved.status).toBe(200);
            expect(given.status === 200 || given.body.EM === "employee_branch_changed").toBe(true);
            expect((await stored(an.account)).map(({ role }) => role)).toEqual(["CUSTOMER"]);
        }
    }, 30_000);

    it("takes the work away at the next request, however the owner does it, and only in this shop", async () => {
        const ways: Record<string, (an: Staff) => request.Test> = {
            "no role": (an) => minh(a).put(`/staff/${an.employee}/grants`, { grants: [] }),
            "account removed": (an) => minh(a).put(`/employee/${an.employee}/account`, { accountId: null }),
            "moved to another branch": (an) => minh(a).put(`/employee/${an.employee}/transfer`, { branchId: a.warehouse }),
            "left the shop": (an) => minh(a).delete(`/employee/delete/${an.employee}`),
        };
        for (const [way, revoke] of Object.entries(ways)) {
            const an = await employ(a);
            await employ(b, an).then(({ employee }) => grant(b, employee, "SALES_STAFF").expect(200));
            await grant(a, an.employee, "BRANCH_MANAGER").expect(200);
            const here = by(an.account, a.owner.storeId);
            await here.get(`/order/branch/${a.shop.outlet}`).expect(200);
            await revoke(an).expect(200);
            expect((await here.get(`/order/branch/${a.shop.outlet}`)).status, way).toBe(401);
            await signIn(a.owner.storeId, an.email).expect(401);
            await by(an.account, b.owner.storeId).get(`/order/branch/${b.shop.outlet}`).expect(200);
        }
    }, 30_000);

    it("gives nothing back when an account is linked again", async () => {
        const an = await employ(a);
        const other = await register();
        const link = (email: string) => minh(a).put(`/employee/${an.employee}/account`, { email });
        await grant(a, an.employee, "SALES_STAFF").expect(200);
        await link(other.email).expect(200);
        for (const account of [an.account, other.account]) expect((await stored(account)).map(({ role }) => role)).toEqual(["CUSTOMER"]);
        await link(an.email).expect(200);
        await signIn(a.owner.storeId, an.email).expect(401);
        await grant(a, an.employee, "SALES_STAFF").expect(200);
        await signIn(a.owner.storeId, an.email).expect(200);
    });

    it("treats the staff of another shop as unknown and never reaches its branches", async () => {
        const an = await employ(a);
        await grant(a, an.employee, "SALES_STAFF").expect(200);
        const before = await stored(an.account);
        const attempts = (employee: string) => [minh(b).get(`/staff/${employee}/grants`), minh(b).put(`/staff/${employee}/grants`, { grants: [] }),
            grant(b, employee, "BRANCH_MANAGER"), grant(b, employee, "BRANCH_MANAGER", a.shop.outlet),
            minh(b).put(`/employee/${employee}/account`, { email: an.email })];
        const [theirs, nobodys] = [await Promise.all(attempts(an.employee)), await Promise.all(attempts(unknown))];
        expect(theirs.map(({ status, body }) => [status, body])).toEqual(nobodys.map(({ status, body }) => [status, body]));
        expect(theirs.map(({ status }) => status)).toEqual([404, 404, 404, 404, 404]);
        for (const branchId of [b.shop.outlet, a.warehouse, unknown]) {
            expect((await grant(a, an.employee, "BRANCH_MANAGER", branchId).expect(409)).body.EM).toBe("employee_branch_changed");
        }
        for (const visitor of [an.account, b.owner.accountId, adminId, (await register()).account]) {
            const { status } = await by(visitor, a.owner.storeId).put(`/staff/${an.employee}/grants`, { grants: [] });
            expect([401, 403]).toContain(status);
        }
        expect(await stored(an.account)).toEqual(before);
    });

    it("grants only to an active employee with an active account", async () => {
        const refusal = async (employee: string) => (await grant(a, employee, "SALES_STAFF").expect(409)).body.EM;
        expect(await refusal(await hire(a))).toBe("account_not_linked");

        const an = await employ(a);
        await run("UPDATE accounts SET status = 'locked' WHERE id = ?", [an.account]);
        expect(await refusal(an.employee)).toBe("account_not_active");
        await run("UPDATE accounts SET status = 'active' WHERE id = ?", [an.account]);
        await minh(a).delete(`/employee/delete/${an.employee}`).expect(200);
        expect(await refusal(an.employee)).toBe("employee_not_active");
        expect((await stored(an.account)).map(({ role }) => role)).toEqual(["CUSTOMER"]);
    });

    it("links by verified email, and does not say why an email cannot be used", async () => {
        const an = await register();
        const employee = await hire(a);
        const link = (id: string, email: string) => minh(a).put(`/employee/${id}/account`, { email });
        const [unverified, locked] = [await register(), await register()];
        await run("UPDATE accounts SET email_verified_at = NULL WHERE id = ?", [unverified.account]);
        await run("UPDATE accounts SET status = 'locked' WHERE id = ?", [locked.account]);
        const nobody = (await link(employee, `${randomUUID()}@example.test`).expect(404)).body;
        for (const { email } of [unverified, locked]) expect((await link(employee, email).expect(404)).body).toEqual(nobody);

        const { body } = await link(employee, an.email.toUpperCase()).expect(200);
        expect(body.DT).toMatchObject({ id: employee, accountId: an.account });
        expect(JSON.stringify(body)).not.toContain(an.email);
        expect((await link(await hire(a), an.email).expect(409)).body.EM).toBe("account_already_linked");
        await signIn(a.owner.storeId, an.email).expect(401);
    });

    it("leaves a platform role alone", async () => {
        const admin = by(adminId, (await rows<{ id: string }>("SELECT id FROM stores WHERE slug = 'happyshop'"))[0]!.id);
        const branchId = (await admin.post("/branch/create", { code: `HS-${randomUUID().slice(0, 8).toUpperCase()}`,
            name: "Quầy", address: "4 Lê Lợi", type: "branch" }).expect(200)).body.DT.id;
        const employee = (await admin.post("/employee/create", { branchId, accountId: adminId,
            code: `NV-${randomUUID().slice(0, 8).toUpperCase()}`, fullName: "Quản trị" }).expect(200)).body.DT.id;
        await admin.put(`/staff/${employee}/grants`, { grants: [{ roleCode: "SALES_STAFF", branchId }] }).expect(200);
        for (const change of [admin.put(`/staff/${employee}/grants`, { grants: [] }), admin.put(`/employee/${employee}/account`, { accountId: null })]) {
            await change.expect(200);
            expect((await stored(adminId)).map(({ role }) => role)).toEqual(["SUPER_ADMIN"]);
        }
    });

    it("offers and grants no role on a database whose roles hold no permission yet", async () => {
        const an = await employ(a);
        const schema = `unseeded_${randomUUID().slice(0, 8)}`;
        await run(`CREATE SCHEMA ${schema}`);
        await run(`CREATE TABLE ${schema}.role_permissions (LIKE public.role_permissions)`);
        const old = createV2Sequelize(env.V2_MIGRATIONS_TARGET_DATABASE);
        old.addHook("afterConnect", async (connection) => {
            await (connection as { query: (sql: string) => Promise<unknown> }).query(`SET search_path TO ${schema}, public`);
        });
        try {
            const repository = new SequelizeEmployeeAssignmentV2Repository(createSalesV2Persistence(old));
            const id = serializeEntityId(an.employee);
            expect(await repository.readGrants(a.owner, id)).toMatchObject({ kind: "grants", access: { roles: [] } });
            expect(await repository.replaceGrants(a.owner, id, { roleCode: "SALES_STAFF", branchId: serializeEntityId(a.shop.outlet) },
                serializeEntityId(a.owner.accountId))).toEqual({ kind: "role_not_ready" });
        } finally {
            await old.close();
            await run(`DROP SCHEMA ${schema} CASCADE`);
        }
    });
});
