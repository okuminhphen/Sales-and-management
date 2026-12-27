import { describe, expect, it, vi } from "vitest";
import bcrypt from "bcryptjs";
import { bcryptPasswordHasher } from "../../src/modules/identity-access/application/password-hasher.js";
import { CustomerAuthV2Service, type CustomerAuthV2Repository } from "../../src/modules/identity-access/application/customer-auth-v2.service.js";
import { AccountPasswordV2Service } from "../../src/modules/identity-access/application/account-password-v2.service.js";
import { createRegisterV2Body, ownCustomerPatchV2, ownPasswordChangeV2 } from "../../src/modules/identity-access/interfaces/http/identity-v2.dto.js";
import type { V2AccessContext } from "../../src/modules/identity-access/application/access-context.js";

/** Fixtures without a shop land in happyshop, the first shop of every database. */
const happyshop = { storeId: "1" };

describe("Customer identity regression", () => {
  it("rejects login when the accepted long password differs after byte 72", async () => {
    const original = "a".repeat(72) + "-original";
    const changed = "a".repeat(72) + "-different";
    expect(createRegisterV2Body(false).safeParse({ email: "audit@example.test", phone: "0901234567", username: "audit", password: original }).success).toBe(true);
    const hash = await bcryptPasswordHasher.hash(original);
    const repository: CustomerAuthV2Repository = {
      registerVerifiedCustomer: vi.fn(), openProfile: vi.fn(), recordSuccessfulLogin: vi.fn(async () => {}),
      findCredentialByEmailOrPhone: vi.fn(async () => ({ accountId: "9", email: "audit@example.test", passwordHash: hash, accountStatus: "active" as const, profile: { customerId: "7", customerStatus: "active" as const }, role: { code: "CUSTOMER" as const, name: "Customer" } })),
    };
    const service = new CustomerAuthV2Service({ repository, passwordHasher: bcryptPasswordHasher, verificationGateway: { claim: vi.fn(), release: vi.fn(), finalize: vi.fn() } });
    await expect(service.login(happyshop, { emailOrPhone: "audit@example.test", password: changed })).resolves.toEqual({ kind: "invalid_credentials" });
  });

  it("changes an accepted password when only its suffix after byte 72 changes", async () => {
    const currentPassword = "a".repeat(72) + "-original";
    const newPassword = "a".repeat(72) + "-new";
    expect(ownPasswordChangeV2.safeParse({ currentPassword, newPassword, confirmPassword: newPassword }).success).toBe(true);
    const currentHash = await bcryptPasswordHasher.hash(currentPassword);
    let savedHash = currentHash;
    const service = new AccountPasswordV2Service({ passwordHasher: bcryptPasswordHasher, repository: { getActivePasswordHash: async () => currentHash, replacePasswordHash: async input => { savedHash = input.nextHash; return true; } } });
    await expect(service.changeOwnPassword({ accountId: "9", storeId: "1", customerId: "7", employeeId: null, grants: [] } as V2AccessContext, currentPassword, newPassword)).resolves.toEqual({ kind: "password_changed", passwordTag: expect.stringMatching(/^[a-f0-9]{32}$/) });
    await expect(bcryptPasswordHasher.compare(currentPassword, savedHash)).resolves.toBe(false);
    await expect(bcryptPasswordHasher.compare(newPassword, savedHash)).resolves.toBe(true);
  });

  it("rejects non-phone characters at registration as at profile update", () => {
    expect(ownCustomerPatchV2.safeParse({ phone: "abcdefghij" }).success).toBe(false);
    expect(createRegisterV2Body(false).safeParse({ email: "audit@example.test", phone: "abcdefghij", username: "audit", password: "valid-password" }).success).toBe(false);
  });

  it.each(["a".repeat(72), "á".repeat(36), "legacy-password"])("preserves a supported legacy credential at the byte boundary (%#)", async password => {
    const legacyHash = await bcrypt.hash(password, 4);
    await expect(bcryptPasswordHasher.compare(password, legacyHash)).resolves.toBe(true);
    await expect(bcryptPasswordHasher.compare(`${password}-suffix`, legacyHash)).resolves.toBe(false);
  });

  it("does not claim to verify a lost suffix on an existing legacy hash", async () => {
    const password = "a".repeat(72) + "-original";
    const legacyHash = await bcrypt.hash(password, 4);
    await expect(bcryptPasswordHasher.compare(password, legacyHash)).resolves.toBe(false);
    await expect(bcryptPasswordHasher.compare("a".repeat(72) + "-different", legacyHash)).resolves.toBe(false);
  });

  it("upgrades a supported legacy credential only on an explicit password change", async () => {
    const currentPassword = "legacy-password";
    const newPassword = "á".repeat(64);
    const currentHash = await bcrypt.hash(currentPassword, 4);
    let savedHash = currentHash;
    const service = new AccountPasswordV2Service({ passwordHasher: bcryptPasswordHasher, repository: { getActivePasswordHash: async () => currentHash, replacePasswordHash: async input => { savedHash = input.nextHash; return true; } } });
    await expect(service.changeOwnPassword({ accountId: "9", storeId: "1", customerId: "7", employeeId: null, grants: [] } as V2AccessContext, currentPassword, newPassword)).resolves.toEqual({ kind: "password_changed", passwordTag: expect.stringMatching(/^[a-f0-9]{32}$/) });
    await expect(bcryptPasswordHasher.compare(currentPassword, savedHash)).resolves.toBe(false);
    await expect(bcryptPasswordHasher.compare(newPassword, savedHash)).resolves.toBe(true);
    await expect(bcryptPasswordHasher.compare("á".repeat(63) + "x", savedHash)).resolves.toBe(false);
  });

  it.each(["á".repeat(64), "😀".repeat(64), "a".repeat(128)])("checks the full newly hashed Unicode or maximum length password (%#)", async password => {
    const hash = await bcryptPasswordHasher.hash(password);
    expect(hash.length).toBeLessThanOrEqual(255);
    await expect(bcryptPasswordHasher.compare(password, hash)).resolves.toBe(true);
    await expect(bcryptPasswordHasher.compare(password.slice(0, -2) + "XX", hash)).resolves.toBe(false);
  });

  it.each(["0901234567", "+84 (90) 123-4567", "1".repeat(30)])("accepts the same phone syntax for registration and profile (%s)", phone => {
    expect(createRegisterV2Body(false).safeParse({ email: "audit@example.test", phone, username: "audit", password: "valid-password" }).success).toBe(true);
    expect(ownCustomerPatchV2.safeParse({ phone }).success).toBe(true);
  });

  it.each(["090abc1234", "1234567", "+---()---", "1".repeat(31)])("rejects an invalid registration phone (%s)", phone => {
    expect(createRegisterV2Body(false).safeParse({ email: "audit@example.test", phone, username: "audit", password: "valid-password" }).success).toBe(false);
  });
});
