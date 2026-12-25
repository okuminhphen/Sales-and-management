import { randomBytes, randomUUID } from "node:crypto";
import type { V2Persistence } from "../../../src/database/v2/persistence.js";
import type { V2AccessContext } from "../../../src/modules/identity-access/application/access-context.js";
import { SequelizePaymentConfigRepository } from "../../../src/modules/payment/persistence/payment-config.repository.js";
import { SecretBox } from "../../../src/security/secret-box.js";

/** One key for the whole test run. It never leaves this process. */
export const testBox = SecretBox.fromKeys(randomBytes(32).toString("base64"))!;

/** Lets a shop take VNPay, as if VNPay had accepted this merchant. */
export const giveTestMerchant = async (persistence: V2Persistence, owner: V2AccessContext, tmnCode = randomUUID().slice(0, 8).toUpperCase()) => {
    const merchant = { tmnCode, hashSecret: randomBytes(24).toString("hex") };
    await new SequelizePaymentConfigRepository(persistence, testBox).replace(owner, { ...merchant, actorAccountId: owner.accountId as never });
    return merchant;
};
