import { randomUUID } from "node:crypto";
import { QueryTypes } from "sequelize";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { createV2Sequelize } from "../../src/database/v2/connection.js";
import { runV2Migrations } from "../../src/database/v2/migrate.js";
import { createSalesV2Persistence } from "../../src/database/v2/models.js";
import { assertV2RuntimeReady } from "../../src/database/v2/runtime.js";
import { seedV2Database } from "../../src/database/v2/seed.js";
import { createV2AuthMiddleware } from "../../src/modules/identity-access/interfaces/http/v2-auth.middleware.js";
import { SequelizeCustomerAuthV2Repository } from "../../src/modules/identity-access/persistence/customer-auth-v2.repository.js";
import { SequelizeV2AccessContextRepository } from "../../src/modules/identity-access/persistence/v2-access-context.repository.js";
import { createStudioRouter } from "../../src/modules/stores/interfaces/http/studio.routes.js";
import { StudioRepository } from "../../src/modules/stores/persistence/studio.repository.js";
import { signV2AccessToken } from "../../src/security/v2-access-token.js";

/** Fixtures without a shop land in happyshop, the first shop of every database. */
const happyshop = { storeId: "1" };

describe.skipIf(process.env.RUN_DATABASE_V2_TESTS !== "true")("Private store drafts on PostgreSQL", () => {
    let db: ReturnType<typeof createV2Sequelize>;
    let app: ReturnType<typeof createApp>;
    let a: string, b: string;
    const emails = [randomUUID() + "@example.test"];
    const sample = () => ({ name: "Góc Phố", slug: "shop-" + randomUUID(), industryCode: "general" });
    const create = (token: string, shop: object, key = randomUUID().toString()) => request(app)
        .post("/api/v1/stores").set("Authorization", token).set("Idempotency-Key", key).send(shop);
    const read = (token: string, id: string) => request(app)
        .get("/api/v1/stores/" + id + "/storefront").set("Authorization", token);
    const save = (token: string, id: string, body: object, key = randomUUID().toString()) => request(app)
        .put("/api/v1/stores/" + id + "/storefront/draft").set("Authorization", token)
        .set("Idempotency-Key", key).send(body);

    beforeAll(async () => {
        const target = env.V2_MIGRATIONS_TARGET_DATABASE;
        if (!target?.endsWith("_test")) throw new Error("Requires an isolated test database.");
        await runV2Migrations("up");
        await runV2Migrations("up");
        db = createV2Sequelize(target);
        await seedV2Database(db, { email: emails[0]!, password: randomUUID() });
        const persistence = createSalesV2Persistence(db);
        await assertV2RuntimeReady(persistence);
        expect(persistence.models.names()).toHaveLength(63);
        const auth = createV2AuthMiddleware({ accessContexts: new SequelizeV2AccessContextRepository(persistence) });
        app = createApp({ apiRouter: createStudioRouter(auth, new StudioRepository(persistence)) });
        const account = async () => {
            const name = randomUUID();
            emails.push(name + "@example.test");
            const result = await new SequelizeCustomerAuthV2Repository(persistence).registerVerifiedCustomer(happyshop, {
                email: name + "@example.test", username: name, phone: "0901234567", passwordHash: "test-only",
            });
            if (result.kind !== "created") throw new Error("Fixture registration failed");
            return "Bearer " + signV2AccessToken({ version: 2, accountId: result.accountId, customerId: result.customerId,
                employeeId: null, roleGrants: [{ roleCode: "CUSTOMER", scope: { type: "global" } }] });
        };
        a = await account();
        b = await account();
    }, 30000);
    afterAll(async () => {
        if (!db) return;
        // The races above need independent commits. Remove only this suite's randomly named fixtures.
        const owners = "SELECT id FROM accounts WHERE email IN (:emails)";
        const remove = (sql: string) => db.query(sql, { replacements: { emails, storeId: happyshop.storeId } });
        try {
            for (const table of ["outbox_events", "store_commands", "storefronts", "storefront_revisions", "categories"])
                await remove(`DELETE FROM ${table} WHERE store_id IN (SELECT id FROM stores WHERE owner_account_id IN (${owners}))`);
            await remove(`DELETE FROM stores WHERE owner_account_id IN (${owners})`);
            await remove(`DELETE FROM customers WHERE store_id = :storeId AND account_id IN (${owners})`);
            await remove(`DELETE FROM account_roles WHERE (store_id IS NULL OR store_id = :storeId) AND account_id IN (${owners})`);
            await remove("DELETE FROM accounts WHERE email IN (:emails)");
        } finally { await db.close(); }
    });

    it("protects the authenticated boundary and rejects impersonation", async () => {
        await request(app).get("/api/v1/me/stores").expect(401);
        await create(a, { ...sample(), ownerAccountId: "99" }).expect(400);
        await create(a, { ...sample(), slug: "happyshop" }).expect(400);
        await request(app).post("/api/v1/stores").set("Authorization", a).send(sample()).expect(400);
        const response = await request(app).get("/api/v1/industries").set("Authorization", a).expect(200);
        expect(response.body.data.map((row: { code: string }) => row.code)).toEqual(["fashion","electronics","furniture","general"]);
    });

    it("creates all four private solutions without sharing owner data or using global catalog tables", async () => {
        for (const industryCode of ["fashion","electronics","furniture","general"]) {
            const input = { ...sample(), industryCode };
            const { body: { data } } = await create(a, input).expect(201);
            expect(data).toMatchObject({ storeId: expect.any(String), version: "1", draftRevisionId: expect.any(String) });
            const mine = await read(a, data.storeId).expect(200);
            expect(mine.body.data).toMatchObject({ ...input, ...data });
            expect(mine.body.data.categories.length).toBeGreaterThan(0);
            expect(mine.headers["cache-control"]).toContain("no-store");
            await read(b, data.storeId).expect(404);
            await save(b, data.storeId, { config: mine.body.data.config, expectedVersion: "1" }).expect(404);
            await request(app).get("/api/v1/shops/" + input.slug).expect(404);
        }
        const other = await request(app).get("/api/v1/me/stores").set("Authorization", b).expect(200);
        expect(other.body.data).toEqual([]);
        expect((await request(app).get("/api/v1/me/stores").set("Authorization", a)).body.data).toHaveLength(4);
    });

    it("serializes retries and slug races, records one event and enforces same-store revision FKs", async () => {
        const input = sample(), key = randomUUID();
        const responses = await Promise.all([create(a, input, key), create(a, input, key)]);
        expect(responses.map((r) => r.status)).toEqual([201,201]);
        expect(responses[1].body.data).toEqual(responses[0].body.data);
        const { storeId } = responses[0].body.data;
        expect((await create(a, sample(), key).expect(409)).body.error.code).toBe("IDEMPOTENCY_CONFLICT");
        const race = sample();
        const two = await Promise.all([create(a, race), create(b, race)]);
        expect(two.map((r) => r.status).sort()).toEqual([201,409]);
        const other = two.find((r) => r.status === 201)!.body.data;
        await expect(db.query("UPDATE storefronts SET draft_revision_id=? WHERE store_id=?",
            { replacements: [other.draftRevisionId, storeId] })).rejects.toThrow(/foreign key/i);
        const events = await db.query("SELECT store_id::text AS \"storeId\" FROM outbox_events WHERE aggregate_id=? AND event_type='store.created'",
            { type: QueryTypes.SELECT, replacements: [storeId] });
        expect(events).toEqual([{ storeId }]);
    });

    it("replays the original command before version comparison and rejects stale edits", async () => {
        const shop = sample(), createKey = randomUUID();
        const { body: { data } } = await create(a, shop, createKey).expect(201);
        const config = (await read(a, data.storeId)).body.data.config;
        const edit = { expectedVersion: "1", config: { ...config, home: [{ type: "hero", style: "plain", title: "Hàng mới" }] } };
        await save(a, data.storeId, { ...edit, config: { ...config, script: "invalid" } }).expect(400);
        const key = randomUUID();
        const first = await save(a, data.storeId, edit, key).expect(200);
        expect(first.body.data.version).toBe("2");
        expect((await save(a, data.storeId, edit, key)).body.data).toEqual(first.body.data);
        expect((await create(a, shop, createKey)).body.data).toEqual(data);
        expect((await save(a, data.storeId, edit).expect(409)).body.error.code).toBe("STALE_DRAFT");
        const fromTwoTabs = await Promise.all([save(a, data.storeId, { config, expectedVersion: "2" }),
            save(a, data.storeId, { ...edit, expectedVersion: "2" })]);
        expect(fromTwoTabs.map((r) => r.status).sort()).toEqual([200,409]);
        expect((await read(a, data.storeId)).body.data.version).toBe("3");
        await db.query("UPDATE stores SET status='suspended' WHERE id=?", { replacements: [data.storeId] });
        await read(a, data.storeId).expect(403);
        await save(a, data.storeId, edit, key).expect(403);
    });

    it("rolls back shop, revision and event on a failed atomic command", async () => {
        const shop = sample();
        let inserts = 0;
        db.addHook("beforeQuery", "studio-failure", (options) => {
            if (options.type === QueryTypes.INSERT && ++inserts === 5) throw new Error("Command log unavailable");
        });
        try { await create(a, shop).expect(503); }
        finally { db.removeHook("beforeQuery", "studio-failure"); }
        const rows = await db.query("SELECT id FROM stores WHERE slug=?", { replacements: [shop.slug], type: QueryTypes.SELECT });
        expect(rows).toHaveLength(0);
        await create(a, shop).expect(201);
    });
});
