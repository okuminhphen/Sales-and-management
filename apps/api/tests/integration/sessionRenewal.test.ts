import { SequelizeAccountPasswordV2Repository } from "../../src/modules/identity-access/persistence/account-password-v2.repository.js";
import { randomUUID } from "node:crypto";
import type { Express } from "express";
import jwt from "jsonwebtoken";
import { QueryTypes, type Sequelize } from "sequelize";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import * as redis from "../../src/config/redis.js";
import { createV2Sequelize } from "../../src/database/v2/connection.js";
import { runV2Migrations } from "../../src/database/v2/migrate.js";
import { createSalesV2Persistence } from "../../src/database/v2/models.js";
import type { V2Persistence } from "../../src/database/v2/persistence.js";
import { seedV2Database } from "../../src/database/v2/seed.js";
import type { CatalogMediaProvider } from "../../src/modules/catalog/application/catalog-media-provider.js";
import { bcryptPasswordHasher } from "../../src/modules/identity-access/application/password-hasher.js";
import { legacyStoreId } from "../../src/modules/stores/persistence/legacy-store.js";
import { createApiV2Router } from "../../src/routes/api-v2.js";
import { signV2AccessToken, verifyV2AccessToken } from "../../src/security/v2-access-token.js";
import { hireTestStaff, joinTestShop, openTestBuyer, openTestShop, publishTestShop, stockTestShop } from "./support/testShop.js";

const disabled = process.env.RUN_DATABASE_V2_TESTS !== "true";
const password = "session-renewal-123";
const base = "/api/v1";
const claims = (token: string) => jwt.decode(token) as jwt.JwtPayload;
const minute = 60_000;
const revoked = new Set<string>();
const cache = {
    incr: vi.fn(async (_key: string) => 1), expire: vi.fn(), ttl: async () => 60,
    get: vi.fn(async (key: string) => revoked.has(key) ? "1" : null),
    set: vi.fn(async (key: string, value: string, options: object) => { revoked.add(key); return "OK"; }),
};

describe.skipIf(disabled)("Browser session renewal with PostgreSQL", () => {
    let db: Sequelize, app: Express, persistence: V2Persistence, happy: string, hash: string;
    const email = async (id: string) => (await db.query<{ email: string }>("SELECT email FROM accounts WHERE id = ?",
        { replacements: [id], type: QueryTypes.SELECT }))[0]!.email;
    const post = (path: string, token: string) => request(app).post(path).set("Authorization", "Bearer " + token);
    const refresh = (token: string) => post(base + "/renew", token);
    const login = async (id: string, path = base, admin = false): Promise<string> => {
        const name = await email(id);
        return (await request(app).post(path + (admin ? "/admin/login" : "/login"))
            .send(admin ? { username: name, password } : { emailOrPhone: name, password }).expect(200)).body.DT.token;
    };
    const buyer = async () => {
        const id = await openTestBuyer(persistence, hash);
        const context = await joinTestShop(persistence, id, happy);
        return { id, context, token: await login(id) };
    };
    beforeAll(async () => {
        const target = env.V2_MIGRATIONS_TARGET_DATABASE;
        if (!target?.endsWith("_test")) throw new Error("Requires isolated test database");
        await runV2Migrations("up");
        db = createV2Sequelize(target);
        persistence = createSalesV2Persistence(db);
        await seedV2Database(db, { email: randomUUID() + "@example.test", password });
        happy = await legacyStoreId(persistence);
        hash = await bcryptPasswordHasher.hash(password);
        vi.spyOn(redis, "getReadyRedisClient").mockReturnValue(cache as unknown as ReturnType<typeof redis.getReadyRedisClient>);
        app = createApp({ apiRouter: createApiV2Router({ persistence, mediaProvider: {} as CatalogMediaProvider }) });
    }, 60000);
    afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); });
    afterAll(async () => { vi.restoreAllMocks(); await db?.close(); });

    it("renews before and 14 minutes after expiry, caps the final JWT and checks both deadlines", async () => {
        const { token } = await buyer();
        const start = claims(token);
        const at = (minutes: number) => vi.setSystemTime(start.iat! * 1000 + minutes * minute);
        vi.useFakeTimers({ toFake: ["Date"] });
        at(11);
        const first = (await refresh(token).expect(200)).body.DT.token;
        expect(start.sid).toMatch(/^[a-f0-9-]{36}$/);
        expect(start.startedAt).toBe(start.iat);
        expect(start.exp! - start.iat!).toBe(900);
        expect(claims(first).sid).toBe(start.sid);
        expect(JSON.stringify(start)).not.toContain(hash);
        expect(cache.incr).toHaveBeenCalledWith(expect.stringContaining(start.sid));
        at(29);
        await request(app).get(base + "/profile").set("Authorization", "Bearer " + token).expect(401);
        let next = (await refresh(token).expect(200)).body.DT.token;
        at(120);
        await refresh(token).expect(401);
        for (const minutes of [125, 225, 325, 425, 525, 625, 715]) {
            at(minutes);
            next = (await refresh(next).expect(200)).body.DT.token;
        }
        expect(claims(next)).toMatchObject({ sid: start.sid, startedAt: start.iat, exp: start.iat! + 43200 });
        at(720);
        await refresh(next).expect(401);
    });

    it("accepts up to 60 seconds of issuer clock skew without moving the login time", async () => {
        const { token } = await buyer();
        const start = claims(token);
        vi.useFakeTimers({ toFake: ["Date"] });
        const behind = (seconds: number) => vi.setSystemTime((start.iat! - seconds) * 1000);
        behind(300);
        await refresh(token).expect(401);
        behind(61);
        await refresh(token).expect(401);
        for (const skew of [30, 60]) {
            behind(skew);
            const next = (await refresh(token).expect(200)).body.DT.token;
            expect(claims(next)).toMatchObject({ sid: start.sid, startedAt: start.startedAt });
            expect(claims(next).iat).toBeGreaterThanOrEqual(start.startedAt);
            await refresh(next).expect(200);
        }
    });

    it("revokes a token issued 30 seconds ahead even on immediate logout", async () => {
        const { token } = await buyer();
        const start = claims(token);
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime((start.iat! - 30) * 1000);
        await post(base + "/logout", token).expect(200);
        expect(cache.set).toHaveBeenCalledWith(expect.stringContaining(start.sid), "1", { EX: 43230 });
        vi.setSystemTime(start.iat! * 1000);
        await refresh(token).expect(401);
    });

    it("rejects forged, legacy, disabled and removed customer sessions alike", async () => {
        const { id, token } = await buyer();
        const legacy = signV2AccessToken(verifyV2AccessToken(token));
        await request(app).get(base + "/profile").set("Authorization", "Bearer " + legacy).expect(200);
        const refusal = (await refresh(legacy).expect(401)).body;
        await refresh(jwt.sign(claims(token), "wrong-key")).expect(401, refusal);
        await db.query("UPDATE customers SET status = 'inactive' WHERE store_id = ? AND account_id = ?", { replacements: [happy, id] });
        await refresh(token).expect(401, refusal);
        const other = await buyer();
        await db.query("UPDATE accounts SET status = 'locked' WHERE id = ?", { replacements: [other.id] });
        await refresh(other.token).expect(401, refusal);
    });

    it("binds replacement to the changed password and invalidates all previous tokens for renewal", async () => {
        const { id, context, token } = await buyer();
        const other = await login(id);
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime((claims(token).iat! - 30) * 1000);
        const changed = await request(app).put(base + "/user/update-password/" + context.customerId)
            .set("Authorization", "Bearer " + token).send({ currentPassword: password, newPassword: password + "-next" }).expect(200);
        const replacement = changed.body.DT.token;
        expect(claims(replacement)).toMatchObject({ sid: claims(token).sid, startedAt: claims(token).startedAt });
        expect(claims(replacement).iat).toBeGreaterThanOrEqual(claims(token).startedAt);
        vi.setSystemTime(claims(other).iat! * 1000);
        await refresh(other).expect(401);
        await refresh(token).expect(401);
        await refresh(replacement).expect(200);
    });

    it("revokes an expired session until its absolute deadline and fails closed on Redis errors", async () => {
        const { token } = await buyer();
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(claims(token).iat! * 1000 + 20 * minute);
        vi.spyOn(SequelizeAccountPasswordV2Repository.prototype, "getActivePasswordHash").mockRejectedValueOnce(new Error("offline"));
        await refresh(token).expect(503);
        cache.get.mockRejectedValueOnce(new Error("offline"));
        await refresh(token).expect(503);
        cache.incr.mockRejectedValueOnce(new Error("offline"));
        await refresh(token).expect(503);
        cache.incr.mockResolvedValueOnce(1000);
        await refresh(token).expect(429);
        cache.set.mockRejectedValueOnce(new Error("offline"));
        await post(base + "/logout", token).expect(200);
        await post(base + "/logout", token).expect(200);
        expect(cache.set).toHaveBeenCalledWith(expect.stringContaining(claims(token).sid), "1", { EX: 42000 });
        await refresh(token).expect(401);
    });

    it("checks staff grants in the addressed store even through the gate, and supports slug and customer routes", async () => {
        const a = await openTestShop(persistence), b = await openTestShop(persistence);
        await db.query("UPDATE accounts SET password_hash = ? WHERE id = ?", { replacements: [hash, a.accountId] });
        const shop = await stockTestShop(persistence, a, { price: "100.0000", suffix: randomUUID().slice(0, 8).toUpperCase() });
        const slug = base + "/shops/" + await publishTestShop(persistence, a.storeId);
        const path = base + "/stores/" + a.storeId;
        const owner = await login(a.accountId, path, true);
        const employee = await openTestBuyer(persistence, hash);
        await hireTestStaff(persistence, employee, { storeId: a.storeId, branchId: shop.outlet, roleCode: "SALES_STAFF" });
        const staff = await login(employee, path, true);
        await joinTestShop(persistence, employee, a.storeId);
        const customer = await login(employee, slug);
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(Date.now() + 16 * minute);
        await request(app).get(path + "/profile").set("Authorization", "Bearer " + owner).expect(401);
        await post(path + "/admin/renew", owner).expect(200);
        await post(slug + "/admin/renew", owner).expect(200);
        await post(slug + "/renew", customer).expect(200);
        await post(path + "/renew", customer).expect(200);
        await post(base + "/stores/" + b.storeId + "/admin/renew", owner).expect(401);
        await post(path + "/admin/renew", staff).expect(200);
        await db.query("DELETE FROM account_roles WHERE account_id = ? AND branch_id = ?", { replacements: [employee, shop.outlet] });
        await post(path + "/admin/renew", staff).expect(401);
        await post(path + "/logout", owner).expect(200);
        await post(path + "/admin/renew", owner).expect(401);
    });
});
