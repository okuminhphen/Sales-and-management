import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { QueryTypes, Sequelize } from "sequelize";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { env } from "../../src/config/env.js";
import { createSalesV2Persistence } from "../../src/database/v2/models.js";
import { runV2Migrations } from "../../src/database/v2/migrate.js";
import { seedV2Database } from "../../src/database/v2/seed.js";
import { createIdentityV2Router } from "../../src/routes/identity-v2.js";

// Each case runs several bcrypt hashes; under full-suite CPU load they exceed the 5 s default.
describe.skipIf(process.env.RUN_DATABASE_V2_TESTS !== "true")("Account cases over HTTP with real PostgreSQL", { timeout: 20_000 }, () => {
  let sequelize: Sequelize;
  let app: express.Express;
  const password = "account-initial-password";
  const createCustomer = async () => {
    const suffix = randomUUID().replace(/-/g, "");
    const email = `account-${suffix}@example.test`;
    const created = await request(app).post("/register").send({ email, username: `account_${suffix}`, phone: "0901234567", password, emailVerificationToken: randomUUID() }).expect(200);
    const login = await request(app).post("/login").send({ emailOrPhone: email, password }).expect(200);
    return { id: created.body.DT.customerId as string, email, token: login.body.DT.token as string };
  };
  beforeAll(async () => {
    if (!env.V2_MIGRATIONS_TARGET_DATABASE?.endsWith("_test") || env.DATABASE_NAME !== env.V2_MIGRATIONS_TARGET_DATABASE) throw new Error("Explicit matching _test database required");
    await runV2Migrations("up");
    sequelize = new Sequelize(env.DATABASE_NAME, env.DATABASE_USER, env.DATABASE_PASSWORD, { host: env.DATABASE_HOST, port: env.DATABASE_PORT, dialect: "postgres", logging: false});
    await sequelize.authenticate();
    // Registration needs the seeded CUSTOMER role; do not depend on another file having seeded first.
    await seedV2Database(sequelize, { email: "account-cases-admin@example.test", password: "test-only-account-cases-seed-password" });
    app = express().use(express.json()).use(createIdentityV2Router({ persistence: createSalesV2Persistence(sequelize),
      verificationGateway: { claim: async () => ({ success: true }), release: async () => true, finalize: async () => true },
      loginRateLimit: (_request, _response, next) => next(), emailVerificationRequired: true,
    }));
  });
  afterAll(async () => { await sequelize?.close(); });

  it("persists partial profile fields without forcing unchanged null fields", async () => {
    const customer = await createCustomer();
    await sequelize.query("UPDATE customers SET full_name = NULL, phone = NULL WHERE id = ?", { replacements: [customer.id], type: QueryTypes.UPDATE });
    const endpoint = `/user/update/${customer.id}`;
    const name = await request(app).put(endpoint).set("Authorization", `Bearer ${customer.token}`).send({ fullname: " Nguyễn An " }).expect(200);
    expect(name.body.DT).toMatchObject({ fullname: "Nguyễn An", phone: null, email: customer.email });
    const phone = await request(app).put(endpoint).set("Authorization", `Bearer ${customer.token}`).send({ phone: "+84 (90) 123-4567" }).expect(200);
    expect(phone.body.DT).toMatchObject({ fullname: "Nguyễn An", phone: "+84 (90) 123-4567" });
    expect((await request(app).get(`/user/${customer.id}`).set("Authorization", `Bearer ${customer.token}`).expect(200)).body.DT).toMatchObject(phone.body.DT);
    for (const invalid of [{ phone: "letters123" }, { fullname: " " }, { fullname: "a".repeat(256) }, { phone: "123" }, { email: "changed@example.test" }]) {
      await request(app).put(endpoint).set("Authorization", `Bearer ${customer.token}`).send(invalid).expect(400);
    }
    const other = await createCustomer();
    await request(app).put(endpoint).set("Authorization", `Bearer ${other.token}`).send({ fullname: "Not owner" }).expect(403);
    await request(app).put(endpoint).send({ fullname: "Not signed in" }).expect(401);
  });

  it("rejects incorrect credentials and invalid new passwords, then changes login credentials", async () => {
    const customer = await createCustomer();
    const endpoint = `/user/update-password/${customer.id}`;
    for (const invalid of [
      { currentPassword: "wrong-password", newPassword: "valid-new-password" },
      { currentPassword: password, newPassword: password },
      { currentPassword: password, newPassword: "short" },
      { currentPassword: password, newPassword: "a".repeat(129) },
      { currentPassword: password, newPassword: "valid-new-password", confirmPassword: "does-not-match" },
    ]) await request(app).put(endpoint).set("Authorization", `Bearer ${customer.token}`).send(invalid).expect(400);
    const next = "account-confirmed-new-password";
    await request(app).put(endpoint).set("Authorization", `Bearer ${customer.token}`).send({ currentPassword: password, newPassword: next, confirmPassword: next }).expect(200);
    await request(app).post("/login").send({ emailOrPhone: customer.email, password }).expect(401);
    await request(app).post("/login").send({ emailOrPhone: customer.email, password: next }).expect(200);
    const other = await createCustomer();
    await request(app).put(endpoint).set("Authorization", `Bearer ${other.token}`).send({ currentPassword: next, newPassword: "another-new-password" }).expect(403);
  });

  it("allows only one of two concurrent password changes with the same old credential", async () => {
    const customer = await createCustomer();
    const passwords = ["concurrent-new-password-a", "concurrent-new-password-b"];
    const results = await Promise.all(passwords.map(newPassword => request(app).put(`/user/update-password/${customer.id}`).set("Authorization", `Bearer ${customer.token}`).send({ currentPassword: password, newPassword })));
    expect(results.filter(result => result.status === 200)).toHaveLength(1);
    expect(results.filter(result => [400, 409].includes(result.status))).toHaveLength(1);
    const winner = passwords[results.findIndex(result => result.status === 200)];
    await request(app).post("/login").send({ emailOrPhone: customer.email, password: winner }).expect(200);
  });
});
