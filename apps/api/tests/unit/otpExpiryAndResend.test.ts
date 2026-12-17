import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TestEmailAdapter } from "../../src/infrastructure/mail/test-email.adapter.js";
import { MemoryOtpStorage } from "../../src/modules/auth/otp/otp.repository.js";
import { OtpService } from "../../src/modules/auth/otp/otp.service.js";

const epoch = new Date("2026-10-19T00:00:00.000Z").getTime();

describe("AUTH01 OTP expiration and resend using isolated memory storage", () => {
  let storage: MemoryOtpStorage;
  let mail: TestEmailAdapter;
  let service: OtpService;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(epoch);
    storage = new MemoryOtpStorage();
    mail = new TestEmailAdapter();
    service = new OtpService(() => storage, () => mail);
  });
  afterEach(() => { vi.useRealTimers(); });

  const newChallenge = async (email: string) => {
    const result = await service.createVerificationChallenge(email);
    if (!result.success) throw new Error(`Challenge rejected: ${result.error}`);
    const code = />(\d{6})</.exec(mail.getLastEmail()?.html ?? "")?.[1];
    if (!code) throw new Error("Expected one OTP in the test-only mail adapter");
    return { ...result.data, code };
  };

  it("accepts an unexpired challenge immediately before its five-minute TTL", async () => {
    const challenge = await newChallenge("before-expiry@example.test");
    vi.setSystemTime(epoch + challenge.expiresInSeconds * 1000 - 1);
    const result = await service.verifyChallenge(challenge.challengeId, challenge.code);
    expect(result).toMatchObject({ success: true, verificationToken: expect.any(String), expiresInSeconds: 600 });
  });

  it("does not issue a registration token when the correct code is submitted after challenge expiration", async () => {
    const challenge = await newChallenge("expired@example.test");
    vi.setSystemTime(epoch + challenge.expiresInSeconds * 1000 + 1);
    const result = await service.verifyChallenge(challenge.challengeId, challenge.code);
    expect(result).toEqual({ success: false, error: "NOT_FOUND" });
    expect(result.verificationToken).toBeUndefined();
    expect(await storage.getChallenge(challenge.challengeId)).toBeNull();
  });

  it("invalidates the old pending challenge after resend and lets only one tab verify the replacement", async () => {
    const old = await newChallenge("resend@example.test");
    vi.setSystemTime(epoch + old.resendAfterSeconds * 1000 + 1);
    const replacement = await newChallenge("  RESEND@EXAMPLE.TEST  ");
    expect(replacement.challengeId).not.toBe(old.challengeId);
    expect(await service.verifyChallenge(old.challengeId, old.code)).toEqual({ success: false, error: "NOT_FOUND" });
    const results = await Promise.all([
      service.verifyChallenge(replacement.challengeId, replacement.code),
      service.verifyChallenge(replacement.challengeId, replacement.code),
    ]);
    const verified = results.filter(result => result.success);
    expect(verified).toHaveLength(1);
    expect(results.filter(result => !result.success)).toEqual([{ success: false, error: "NOT_FOUND" }]);
    const token = verified[0]!.verificationToken!;
    expect(await service.consumeVerificationToken(token, "resend@example.test")).toBe(true);
    expect(await service.consumeVerificationToken(token, "resend@example.test")).toBe(false);
    expect(mail.sentEmails).toHaveLength(2);
  });

  it("rejects a once-verified registration token after its independent ten-minute TTL", async () => {
    const challenge = await newChallenge("token-expiry@example.test");
    const verified = await service.verifyChallenge(challenge.challengeId, challenge.code);
    expect(verified.success).toBe(true);
    vi.setSystemTime(epoch + verified.expiresInSeconds! * 1000 + 1);
    expect(await service.claimVerificationToken(verified.verificationToken!, "token-expiry@example.test"))
      .toEqual({ success: false, error: "NOT_FOUND" });
    expect(await service.consumeVerificationToken(verified.verificationToken!, "token-expiry@example.test")).toBe(false);
  });
});
