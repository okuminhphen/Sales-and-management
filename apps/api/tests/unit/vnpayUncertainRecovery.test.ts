import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { V2Persistence } from "../../src/database/v2/persistence.js";
import type { OrderSummary } from "../../src/modules/commerce/application/order-query-v2.service.js";
import { VnPayGatewayV2 } from "../../src/infrastructure/payment/vnpay-gateway-v2.js";
import { VnPayPaymentCallbackV2Service } from "../../src/modules/payment/application/vnpay-payment-callback-v2.service.js";
import { VnPayPaymentReturnV2Service } from "../../src/modules/payment/application/vnpay-payment-return-v2.service.js";
import { PaymentStatusV2Service } from "../../src/modules/payment/application/payment-status-v2.service.js";
import { SequelizeVnPayPaymentCallbackV2Repository } from "../../src/modules/payment/persistence/vnpay-payment-callback-v2.repository.js";
import { SequelizeVnPayAttemptV2Repository } from "../../src/modules/payment/persistence/vnpay-attempt-v2.repository.js";
import { serializeEntityId, serializeMoney } from "../../src/shared/contracts/database-scalars.js";
import { oneMerchant } from "../support/oneMerchant.js";

const secret = "uncertainty-test-only-secret";
const gateway = new VnPayGatewayV2({ tmnCode: "TEST", hashSecret: secret,
  paymentUrl: "https://pay.example.test/pay", returnUrl: "https://shop.example.test/return" });
const payload = (responseCode: string, transactionStatus: string) => {
  const fields = { vnp_TmnCode: "TEST", vnp_Amount: "10000000", vnp_TxnRef: "V242",
    vnp_ResponseCode: responseCode, vnp_TransactionStatus: transactionStatus, vnp_TransactionNo: "7001" };
  const signed = new URLSearchParams(Object.fromEntries(Object.entries(fields).sort(([a], [b]) => a.localeCompare(b)))).toString();
  return { ...fields, vnp_SecureHash: createHmac("sha512", secret).update(signed).digest("hex") };
};

function fixture(initialStatus = "pending") {
  const payment = { id: "42", orderId: "9", provider: "vnpay", merchantReference: "vnpay:9:old-key", methodId: "1",
    providerTransactionId: null as string | null, amount: "100000.0000", status: initialStatus,
    createdAt: new Date("2026-10-23T00:00:00Z"), configId: null, definitiveFailure: 0 };
  const events = new Map<string, string>();
  const statements: string[] = [];
  const query = async (sql: string, options: { replacements?: unknown[] }) => {
    statements.push(sql);
    const values = options.replacements ?? [];
    if (sql.startsWith("SELECT order_id")) return [{ orderId: "9", storeId: "1" }];
    if (sql.includes("FROM orders")) return [{ id: "9", currency: "VND", customerId: "10", branchId: "2",
      channel: "online", status: "pending", fulfillmentStatus: "unfulfilled", totalAmount: "100000.0000" }];
    if (sql.includes("FROM payment_methods")) return [{ id: "1", isActive: 1 }];
    if (sql.includes("FROM refunds")) return [];
    if (sql.includes("FROM payments")) return [payment];
    if (sql.includes("FROM payment_events")) return events.has(String(values[1])) ? [{ paymentId: "42" }] : [];
    if (sql.startsWith("UPDATE payments")) {
      payment.providerTransactionId = values[0] as string | null;
      payment.status = String(values[1]);
      return [];
    }
    if (sql.includes("INSERT INTO payment_events")) {
      events.set(String(values[2]), String(values[3]));
      if (values[3] === "vnpay.payment.failed.definitive") payment.definitiveFailure = 1;
      return [];
    }
    throw new Error(`Unexpected mutation/query: ${sql}`);
  };
  const persistence = { sequelize: { query }, inTransaction: (work: (transaction: object) => unknown) => work({}) } as unknown as V2Persistence;
  const callbacks = new VnPayPaymentCallbackV2Service({ gateways: oneMerchant(gateway), repository: new SequelizeVnPayPaymentCallbackV2Repository(persistence) });
  const attempts = new SequelizeVnPayAttemptV2Repository(persistence);
  const status = new PaymentStatusV2Service({ orders: { detail: async () => ({ kind: "order", order: {
    id: serializeEntityId("9"), customerId: serializeEntityId("10"), totalAmount: serializeMoney("100000"),
    channel: "online", status: "pending", fulfillmentStatus: "unfulfilled",
  } as OrderSummary }) }, repository: { read: async () => ({ payments: [payment], refunds: [] }) },
    now: () => new Date("2026-10-23T00:01:00Z") });
  return { payment, events, statements, callbacks, attempts, status };
}

const context = { accountId: "1", storeId: "1", customerId: "10", employeeId: null, grants: [] };
const reserve = { orderId: serializeEntityId("9"), customerId: serializeEntityId("10"), requestKey: "new-key", merchant: { configId: null } };

describe("signed VNPay uncertainty cannot authorize another charge", () => {
  it.each([["07", "07"], ["00", "01"], ["24", "01"], ["24", "04"], ["99", "02"], ["00", "05"], ["00", "06"], ["00", "09"], ["88", "88"]])
  ("keeps signed %s/%s processing, blocks a new key, and later accepts success", async (code, state) => {
    const f = fixture();
    const uncertain = payload(code, state);
    expect(await new VnPayPaymentReturnV2Service({ gateways: oneMerchant(gateway) }).handle(uncertain)).toEqual({ kind: "awaiting_confirmation", paymentId: "42" });
    expect(await f.callbacks.handle(uncertain)).toMatchObject({ kind: "processed", status: "processing" });
    expect(await f.callbacks.handle(uncertain)).toMatchObject({ kind: "replayed", status: "processing" });
    expect(await f.status.read(context, "9")).toMatchObject({ status: { paymentStatus: "pending", recovery: { action: "wait" } } });
    expect(await f.attempts.reserve(context, reserve)).toEqual({ kind: "payment_in_progress" });
    expect(f.statements.some(sql => sql.includes("INSERT INTO payments"))).toBe(false);
    expect(await f.callbacks.handle(payload("00", "00"))).toMatchObject({ kind: "processed", status: "completed" });
    expect(await f.callbacks.handle(payload("00", "00"))).toMatchObject({ kind: "replayed", status: "completed" });
    expect(await f.status.read(context, "9")).toMatchObject({ status: { paymentStatus: "paid", recovery: { action: "none" } } });
    expect(f.events.size).toBe(2);
  });

  it("does not trust historical failed rows whose discarded callback codes cannot be recovered", async () => {
    const f = fixture("failed");
    expect(await f.status.read(context, "9")).toMatchObject({ status: { recovery: { action: "wait" } } });
    expect(await f.attempts.reserve(context, reserve)).toEqual({ kind: "payment_in_progress" });
    expect(await f.attempts.reserve(context, { ...reserve, requestKey: "old-key" })).toEqual({ kind: "payment_in_progress" });
  });

  it("records new definitive failure proof and offers a retry only after signed terminal rejection", async () => {
    const f = fixture();
    expect(await f.callbacks.handle(payload("24", "02"))).toMatchObject({ kind: "processed", status: "failed" });
    expect(f.payment.definitiveFailure).toBe(1);
    expect(await f.status.read(context, "9")).toMatchObject({ status: { recovery: { action: "pay" } } });
    expect(await f.attempts.reserve(context, { ...reserve, requestKey: "old-key" })).toMatchObject({ kind: "replayed", status: "failed" });
  });

  it("accepts success for a historical failed event with the same transaction number", async () => {
    const f = fixture("failed");
    f.events.set("vnpay:V242:7001", "vnpay.payment.failed");
    f.payment.providerTransactionId = "7001";
    expect(await f.callbacks.handle(payload("00", "00"))).toMatchObject({ kind: "processed", status: "completed" });
    expect(await f.callbacks.handle(payload("07", "07"))).toMatchObject({ kind: "completed_conflict" });
    expect(f.payment.status).toBe("completed");
  });

  it.each(["09", "10", "11", "12", "13", "24", "51", "65", "75", "79"])(
    "classifies signed rejection %s/02 as a definitive failure", code => {
      expect(gateway.verifyCallback(payload(code, "02"))).toMatchObject({ kind: "verified", outcome: "failed" });
    });
});
