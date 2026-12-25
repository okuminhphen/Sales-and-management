import crypto from "node:crypto";
import express from "express";
import request from "supertest";
import { QueryTypes, Sequelize } from "sequelize";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { env } from "../../src/config/env.js";
import { createSalesV2Persistence } from "../../src/database/v2/models.js";
import { runV2Migrations } from "../../src/database/v2/migrate.js";
import { seedV2Database } from "../../src/database/v2/seed.js";
import { MemoryOtpStorage } from "../../src/modules/auth/otp/otp.repository.js";
import type { VerificationTokenGateway } from "../../src/modules/identity-access/application/customer-auth-v2.service.js";
import { createIdentityV2Router } from "../../src/routes/identity-v2.js";
import { verifyV2AccessToken } from "../../src/security/v2-access-token.js";
import { createInventoryV2Router } from "../../src/routes/inventory-v2.js";
import { createOrderV2Router } from "../../src/routes/order-v2.js";
import { createInventoryTransferV2Router } from "../../src/routes/inventory-transfer-v2.js";
import { HAPPYSHOP, HAPPYSHOP_PROFILE } from "./support/happyshop.js";

const enabled = process.env.RUN_DATABASE_V2_TESTS === "true";
const suffix = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
const password = "remaining-auth-fixture-password-123";
const adminEmail = `remaining-security-admin-${suffix}@example.test`;

describe.skipIf(!enabled)("Remaining AUTH02 RBAC03 ORG03 through real PostgreSQL HTTP authorization", () => {
  let db: Sequelize;
  let app: express.Express;
  let adminBearer: string;
  const memory = new MemoryOtpStorage();
  const gateway: VerificationTokenGateway = {
    claim: (token, email) => memory.claimVerificationToken(token, email),
    release: token => memory.releaseVerificationToken(token),
    finalize: token => memory.finalizeVerificationToken(token),
  };

  const createApp = (verificationGateway = gateway) => {
    const instance = express();
    instance.use(express.json());
    instance.use("/api/v1", createIdentityV2Router({
      persistence: createSalesV2Persistence(db), verificationGateway,
      emailVerificationRequired: true, loginRateLimit: (_req, _res, next) => next(),
    }));
    const persistence = createSalesV2Persistence(db);
    instance.use("/api/v1", createInventoryV2Router(persistence));
    instance.use("/api/v1", createOrderV2Router(persistence));
    instance.use("/api/v1", createInventoryTransferV2Router({ persistence }));
    return instance;
  };

  beforeAll(async () => {
    const target = env.V2_MIGRATIONS_TARGET_DATABASE;
    if (!target?.endsWith("_test") || target !== env.DATABASE_NAME || !env.V2_MIGRATIONS_ENABLED) {
      throw new Error("Explicit enabled migrations and matching DATABASE_NAME/V2 target ending _test are required");
    }
    await runV2Migrations("up");
    db = new Sequelize(target, env.DATABASE_USER, env.DATABASE_PASSWORD, {
      host: env.DATABASE_HOST, port: env.DATABASE_PORT, dialect: "postgres", logging: false, timezone: "+00:00",
    });
    await db.authenticate();
    await seedV2Database(db, { email: adminEmail, password });
    app = createApp();
    const login = await request(app).post("/api/v1/admin/login").send({ username: adminEmail, password }).expect(200);
    adminBearer = `Bearer ${login.body.DT.token}`;
  });
  afterAll(async () => { await db?.close(); });

  it("AUTH02 commits one account/customer/grant for concurrent same-email registrations with distinct verified tokens", async () => {
    const email = `same-email-race-${suffix}@example.test`;
    const tokens = [crypto.randomUUID(), crypto.randomUUID()];
    await Promise.all(tokens.map(token => memory.saveVerificationToken({
      token, email, status: "READY", createdAt: Date.now(), expiresAt: Date.now() + 600_000,
    }, 600)));
    // Both real in-memory claims must be accepted before either registration
    // reaches its PostgreSQL transaction. This exercises distinct-token contention,
    // rather than having the second request rejected by a shared-token claim.
    let releaseClaims!: () => void;
    const bothClaimed = new Promise<void>(resolve => { releaseClaims = resolve; });
    let acceptedClaims = 0;
    const concurrentApp = createApp({ ...gateway, claim: async (token, address) => {
      const result = await gateway.claim(token, address);
      if (result.success) { acceptedClaims += 1; if (acceptedClaims === 2) releaseClaims(); }
      await bothClaimed;
      return result;
    } });
    const responses = await Promise.all(tokens.map((token, index) => request(concurrentApp)
      .post("/api/v1/register").send({ email, username: `same_email_${index}_${suffix}`,
        phone: `090000000${index}`, password, emailVerificationToken: token })));
    expect(acceptedClaims).toBe(2);
    expect(responses.map(response => response.status).sort()).toEqual([200, 409]);
    const winner = responses.findIndex(response => response.status === 200);
    const loser = responses.findIndex(response => response.status === 409);
    expect(responses[loser]!.body).toMatchObject({ EC: 1, EM: "Email already exists", DT: null });
    const rows = await db.query<{ accountId: string; customerId: string; grantId: string }>(
      `SELECT a.id AS "accountId", c.id AS "customerId", ar.id AS "grantId"
       FROM accounts a INNER JOIN customers c ON c.account_id = a.id
       INNER JOIN account_roles ar ON ar.account_id = a.id
       INNER JOIN roles r ON r.id = ar.role_id
       WHERE a.email = ? AND r.code = 'CUSTOMER' AND ar.scope_type = 'global' AND ar.scope_key = 'GLOBAL'`,
      { replacements: [email], type: QueryTypes.SELECT },
    );
    expect(rows).toEqual([{ ...responses[winner]!.body.DT, grantId: expect.stringMatching(/^\d+$/) }]);
    const counts = await db.query<{ accounts: string; customers: string }>(
      `SELECT (SELECT COUNT(*) FROM accounts WHERE email = ?) AS accounts,
       (SELECT COUNT(*) FROM customers c INNER JOIN accounts a ON a.id = c.account_id WHERE a.email = ?) AS customers`,
      { replacements: [email, email], type: QueryTypes.SELECT },
    );
    expect(counts).toEqual([{ accounts: "1", customers: "1" }]);
    expect(await memory.getVerificationToken(tokens[winner]!)).toBeNull();
    expect(await memory.getVerificationToken(tokens[loser]!)).toMatchObject({ status: "READY", email });
    // The rejected transaction releases its claim; deliberate retry remains a
    // clear uniqueness conflict instead of a permanently locked OTP token.
    await request(app).post("/api/v1/register").send({ email, username: `retry_${suffix}`,
      phone: "0900000009", password, emailVerificationToken: tokens[loser] }).expect(409);
    expect(await memory.getVerificationToken(tokens[loser]!)).toMatchObject({ status: "READY" });
  });

  const employeeSession = async (tag: string, permissionCodes = ["employee.read.branch", "employee.manage.branch"]) => {
    const branch = await request(app).post("/api/v1/branch/create").set("Authorization", adminBearer)
      .send({ code: `SEC_${tag}_${suffix.toUpperCase()}`, name: `Security ${tag}`, address: "Test-only branch" }).expect(200);
    const roleCode = `SEC_${tag}_${suffix.toUpperCase()}`;
    const role = await request(app).post("/api/v1/role/create").set("Authorization", adminBearer)
      .send({ code: roleCode, name: `Security ${tag}`, permissionCodes }).expect(200);
    const email = `security-${tag}-${suffix}@example.test`.toLowerCase();
    await db.query(`INSERT INTO accounts (email, password_hash, status, created_at, updated_at)
      SELECT ?, password_hash, 'active', statement_timestamp(), statement_timestamp() FROM accounts WHERE email = ?`,
    { replacements: [email, adminEmail] });
    const accounts = await db.query<{ id: string }>("SELECT id FROM accounts WHERE email = ?", { replacements: [email], type: QueryTypes.SELECT });
    const accountId = accounts[0]!.id;
    const branchId: string = branch.body.DT.id;
    const employee = await request(app).post("/api/v1/employee/create").set("Authorization", adminBearer)
      .send({ accountId, branchId, code: `EMP_${tag}_${suffix.toUpperCase()}`, fullName: `Security employee ${tag}` }).expect(200);
    await db.query(`INSERT INTO account_roles (account_id, role_id, scope_type, scope_key, branch_id, store_id, assigned_at)
      SELECT ?, ?, 'branch', ?, id, store_id, statement_timestamp() FROM branches WHERE id = ?`,
    { replacements: [accountId, role.body.DT.id, `BRANCH:${branchId}`, branchId] });
    const login = await request(app).post("/api/v1/admin/login").send({ username: email, password }).expect(200);
    const token: string = login.body.DT.token;
    expect(verifyV2AccessToken(token)).toMatchObject({ accountId, employeeId: employee.body.DT.id,
      roleGrants: [{ roleCode, scope: { type: "branch", branchId } }] });
    return { accountId, branchId, employeeId: employee.body.DT.id as string, token, bearer: `Bearer ${token}` };
  };

  it("RBAC03 rejects a previously authorized signed JWT after its database grant is revoked", async () => {
    const session = await employeeSession("GRANT");
    await request(app).get(`/api/v1/employee/read/${session.branchId}`).set("Authorization", session.bearer).expect(200);
    await db.query("DELETE FROM account_roles WHERE account_id = ?", { replacements: [session.accountId] });
    // Signature/expiry are still valid and still advertise the original grant.
    expect(verifyV2AccessToken(session.token).roleGrants).toHaveLength(1);
    await request(app).get(`/api/v1/employee/read/${session.branchId}`).set("Authorization", session.bearer)
      .expect(401).expect({ error: { code: "UNAUTHENTICATED", message: "Authentication required" } });
    await request(app).put(`/api/v1/employee/update/${session.employeeId}`).set("Authorization", session.bearer)
      .send({ fullName: "Unauthorized update" }).expect(401);
    const rows = await db.query<{ fullName: string }>("SELECT full_name AS \"fullName\" FROM employees WHERE id = ?",
      { replacements: [session.employeeId], type: QueryTypes.SELECT });
    expect(rows[0]!.fullName).toBe("Security employee GRANT");
  });

  it("ORG03 rejects an old signed employee JWT after deactivation even though its role assignment survives", async () => {
    const session = await employeeSession("DEACT");
    await request(app).get(`/api/v1/employee/read/${session.branchId}`).set("Authorization", session.bearer).expect(200);
    await request(app).delete(`/api/v1/employee/delete/${session.employeeId}`).set("Authorization", adminBearer)
      .expect(200).expect(response => { expect(response.body.DT).toMatchObject({ id: session.employeeId, status: "inactive" }); });
    const rows = await db.query<{ status: string; survivingGrants: string }>(
      `SELECT e.status, (SELECT COUNT(*) FROM account_roles ar WHERE ar.account_id = e.account_id) AS "survivingGrants"
       FROM employees e WHERE e.id = ?`, { replacements: [session.employeeId], type: QueryTypes.SELECT });
    expect(rows).toEqual([{ status: "inactive", survivingGrants: "1" }]);
    expect(verifyV2AccessToken(session.token).employeeId).toBe(session.employeeId);
    await request(app).get(`/api/v1/employee/read/${session.branchId}`).set("Authorization", session.bearer).expect(401);
    await request(app).put(`/api/v1/employee/update/${session.employeeId}`).set("Authorization", session.bearer)
      .send({ fullName: "Unauthorized update" }).expect(401);
  });

  it("RBAC01 INV01 AORD01 REQ02 TRF01 isolates real signed branch sessions against direct paths and forged query/body scope", async () => {
    const permissions = ["employee.read.branch", "employee.manage.branch", "inventory.read.branch",
      "order.read.branch", "order.manage.branch", "stock_request.read.branch", "stock_request.manage.branch",
      "transfer.read.branch", "transfer.manage.branch"];
    const a = await employeeSession("SCOPEA", permissions);
    const b = await employeeSession("SCOPEB", permissions);
    const central = await request(app).post("/api/v1/branch/create").set("Authorization", adminBearer)
      .send({ code: `SEC_CENTRAL_${suffix.toUpperCase()}`, name: "Security supplier", address: "Test-only supplier", type: "central" }).expect(200);
    const centralId: string = central.body.DT.id;
    const one = async <T extends object>(sql: string, replacements: unknown[]): Promise<T> => {
      const rows = await db.query<T>(sql, { replacements, type: QueryTypes.SELECT });
      if (!rows[0]) throw new Error("Missing branch security fixture");
      return rows[0];
    };
    await db.query(`INSERT INTO categories (store_id, catalog_profile_id, code,name,slug,created_at,updated_at) VALUES (${HAPPYSHOP}, ${HAPPYSHOP_PROFILE}, ?,'Scope category',?,statement_timestamp(),statement_timestamp())`,
      { replacements: [`SEC_${suffix.toUpperCase()}`, `sec-${suffix}`] });
    const category = await one<{ id: string }>("SELECT id FROM categories WHERE code = ?", [`SEC_${suffix.toUpperCase()}`]);
    await db.query(`INSERT INTO products (store_id, category_id,name,slug,base_price,status,created_at,updated_at) VALUES (${HAPPYSHOP}, ?,'Scope product',?,'100.0000','active',statement_timestamp(),statement_timestamp())`,
      { replacements: [category.id, `sec-product-${suffix}`] });
    const product = await one<{ id: string }>("SELECT id FROM products WHERE slug = ?", [`sec-product-${suffix}`]);
    await db.query("INSERT INTO sizes (name,created_at,updated_at) VALUES (?,statement_timestamp(),statement_timestamp())", { replacements: [`SEC-${suffix.toUpperCase()}`] });
    const size = await one<{ id: string }>("SELECT id FROM sizes WHERE name = ?", [`SEC-${suffix.toUpperCase()}`]);
    await db.query(`INSERT INTO product_variants (store_id, product_id,option_key,sku,status,created_at,updated_at) VALUES (${HAPPYSHOP}, ?,?,?,'active',statement_timestamp(),statement_timestamp())`,
      { replacements: [product.id, size.id, `SEC-${suffix.toUpperCase()}`] });
    const variant = await one<{ id: string }>("SELECT id FROM product_variants WHERE sku = ?", [`SEC-${suffix.toUpperCase()}`]);
    await db.query(`INSERT INTO inventories (store_id, branch_id,product_variant_id,stock,created_at,updated_at) VALUES (${HAPPYSHOP}, ?,?,3,statement_timestamp(),statement_timestamp()),(${HAPPYSHOP}, ?,?,7,statement_timestamp(),statement_timestamp())`,
      { replacements: [a.branchId, variant.id, b.branchId, variant.id] });
    await db.query(`INSERT INTO orders (store_id, code,checkout_key,fulfillment_branch_id,created_by_account_id,channel,
      fulfillment_type,status,subtotal_amount,total_amount,placed_at,created_at,updated_at)
      VALUES (${HAPPYSHOP}, ?,?,?,?,'in_store','store_pickup','pending','100.0000','100.0000',statement_timestamp(),statement_timestamp(),statement_timestamp())`,
    { replacements: [`SEC-ORDER-${suffix.toUpperCase()}`, `sec-order-${suffix}`, b.branchId, b.accountId] });
    const order = await one<{ id: string }>("SELECT id FROM orders WHERE code = ?", [`SEC-ORDER-${suffix.toUpperCase()}`]);
    const createStock = (session: typeof a) => request(app).post("/api/v1/stock-requests").set("Authorization", session.bearer)
      .send({ fromBranchId: session.branchId, toBranchId: centralId, items: [{ productSizeId: variant.id, quantity: 1, note: "Original request" }] });
    const own = await createStock(a).expect(200);
    const foreign = await createStock(b).expect(200);
    const foreignId: string = foreign.body.DT.id;
    const approved = await request(app).post(`/api/v1/admin/stock-requests/${foreignId}/approve`).set("Authorization", adminBearer).expect(200);
    const transferId: string = approved.body.DT.transferReceiptId;

    // Positive controls establish that A has these permissions at its own branch,
    // rather than passing negative checks merely because the role is powerless.
    await request(app).get(`/api/v1/inventory/${a.branchId}`).set("Authorization", a.bearer).expect(200)
      .expect(response => { expect(response.body.DT).toHaveLength(1); });
    await request(app).get(`/api/v1/inventory/${b.branchId}`).set("Authorization", b.bearer).expect(200);
    await request(app).get(`/api/v1/inventory/${b.branchId}?branchId=${a.branchId}&accountId=${a.accountId}`)
      .set("Authorization", a.bearer).expect(403).expect(response => { expect(response.body.DT).toBeNull(); });
    await request(app).get(`/api/v1/order/branch/${a.branchId}?branchId=${b.branchId}`)
      .set("Authorization", a.bearer).expect(200).expect(response => { expect(response.body.DT).toEqual([]); });
    await request(app).get(`/api/v1/order/branch/${b.branchId}`).set("Authorization", b.bearer).expect(200)
      .expect(response => { expect(response.body.DT).toEqual([expect.objectContaining({ id: order.id })]); });
    await request(app).get(`/api/v1/order/branch/${b.branchId}?branchId=${a.branchId}`)
      .set("Authorization", a.bearer).expect(403);
    await request(app).get(`/api/v1/order/${order.id}?branchId=${a.branchId}`).set("Authorization", a.bearer).expect(404);
    await request(app).get("/api/v1/order/read").set("Authorization", a.bearer).expect(403);
    await request(app).post(`/api/v1/order/${order.id}/cancel`).set("Authorization", a.bearer)
      .send({ reason: "Unauthorized cancellation" }).expect(403);

    await request(app).get(`/api/v1/stock-requests/my/${a.branchId}`).set("Authorization", a.bearer).expect(200)
      .expect(response => { expect(response.body.DT).toEqual([expect.objectContaining({ id: own.body.DT.id })]); });
    await request(app).get(`/api/v1/stock-requests/my/${b.branchId}`).set("Authorization", a.bearer).expect(403);
    await request(app).get(`/api/v1/stock-requests/my/${a.branchId}?fromBranchId=${b.branchId}`).set("Authorization", a.bearer).expect(400);
    await request(app).get("/api/v1/admin/stock-requests/pending").set("Authorization", a.bearer).expect(403);
    await request(app).post("/api/v1/stock-requests").set("Authorization", a.bearer)
      .send({ fromBranchId: b.branchId, toBranchId: centralId, items: [{ productSizeId: variant.id, quantity: 1 }] }).expect(403);
    await request(app).post("/api/v1/stock-requests").set("Authorization", a.bearer)
      .send({ fromBranchId: a.branchId, toBranchId: centralId, createdBy: b.accountId, items: [{ productSizeId: variant.id, quantity: 1 }] }).expect(400);
    await request(app).put(`/api/v1/stock-requests/${foreignId}`).set("Authorization", a.bearer)
      .send({ toBranchId: a.branchId }).expect(403);
    await request(app).put(`/api/v1/stock-requests/${foreignId}`).set("Authorization", a.bearer)
      .send({ fromBranchId: a.branchId, toBranchId: centralId }).expect(400);
    await request(app).delete(`/api/v1/stock-requests/${foreignId}`).set("Authorization", a.bearer).expect(403);
    await request(app).post(`/api/v1/admin/stock-requests/${foreignId}/approve`).set("Authorization", a.bearer).expect(403);

    await request(app).get("/api/v1/transfer-receipts").set("Authorization", a.bearer).expect(200)
      .expect(response => { expect(response.body.DT).toEqual([]); });
    await request(app).get(`/api/v1/transfer-receipts/${transferId}`).set("Authorization", b.bearer).expect(200);
    await request(app).get(`/api/v1/transfer-receipts/${transferId}`).set("Authorization", a.bearer).expect(404);
    await request(app).get(`/api/v1/transfer-receipts?branchId=${b.branchId}`).set("Authorization", a.bearer).expect(400);
    for (const action of ["approve", "dispatch", "cancel"]) {
      await request(app).post(`/api/v1/transfer-receipts/${transferId}/${action}`).set("Authorization", a.bearer).expect(403);
    }
    expect(await one("SELECT status FROM orders WHERE id = ?", [order.id])).toEqual({ status: "pending" });
    expect(await one("SELECT status FROM transfer_receipts WHERE id = ?", [transferId])).toEqual({ status: "pending" });
    expect(await one("SELECT COUNT(*) AS total FROM stock_requests WHERE created_by_account_id IN (?, ?)", [a.accountId, b.accountId]))
      .toEqual({ total: "2" });
    expect(await one("SELECT COUNT(*) AS total FROM inventory_movements WHERE created_by_account_id = ?", [a.accountId]))
      .toEqual({ total: "0" });
  });

  it("ORG02 lets only one of two real concurrent HTTP employee links acquire the same account", async () => {
    const manager = await employeeSession("LINK");
    const employees: string[] = [];
    for (const tag of ["LEFT", "RIGHT"]) {
      const result = await request(app).post("/api/v1/employee/create").set("Authorization", adminBearer)
        .send({ branchId: manager.branchId, code: `LINK_${tag}_${suffix.toUpperCase()}`, fullName: `Link ${tag}` }).expect(200);
      employees.push(result.body.DT.id);
    }
    const email = `link-race-${suffix}@example.test`;
    await db.query("INSERT INTO accounts (email,status,created_at,updated_at) VALUES (?,'active',statement_timestamp(),statement_timestamp())", { replacements: [email] });
    const accounts = await db.query<{ id: string }>("SELECT id FROM accounts WHERE email = ?", { replacements: [email], type: QueryTypes.SELECT });
    const accountId = accounts[0]!.id;
    await request(app).put(`/api/v1/employee/${employees[0]}/account`).set("Authorization", manager.bearer)
      .send({ accountId }).expect(403);
    const results = await Promise.all(employees.map(employeeId => request(app).put(`/api/v1/employee/${employeeId}/account`)
      .set("Authorization", adminBearer).send({ accountId })));
    expect(results.map(result => result.status).sort()).toEqual([200, 409]);
    const winner = results.findIndex(result => result.status === 200);
    expect(results[1 - winner]!.body).toMatchObject({ EC: 1, EM: "account_already_linked", DT: null });
    const rows = await db.query<{ id: string; accountId: string | null }>(
      "SELECT id,account_id AS \"accountId\" FROM employees WHERE id IN (?, ?) ORDER BY id", { replacements: employees, type: QueryTypes.SELECT });
    expect(rows).toEqual(employees.map((id, index) => ({ id, accountId: index === winner ? accountId : null })));
    await request(app).put(`/api/v1/employee/${employees[winner]}/account`).set("Authorization", adminBearer)
      .send({ accountId }).expect(200);
  });
});
