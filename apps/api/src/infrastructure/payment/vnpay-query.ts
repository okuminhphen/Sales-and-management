import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import type { Merchant, MerchantVerdict } from "../../modules/payment/application/payment-config.service.js";
import { reportDependencyFailure } from "../../observability/dependency-failure.js";
import type { VnPayFinding } from "../../modules/payment/application/vnpay-gateway.port.js";
import { serializeMoney } from "../../shared/contracts/database-scalars.js";
import { formatVnPayDate } from "./vnpay-gateway-v2.js";

const MAX_ANSWER_BYTES = 64 * 1024;
/** What VNPay signs in a query, in this order: https://sandbox.vnpayment.vn/apis/docs/truy-van-hoan-tien/querydr&refund.html */
const SIGNED = ["vnp_RequestId", "vnp_Version", "vnp_Command", "vnp_TmnCode", "vnp_TxnRef", "vnp_TransactionDate",
    "vnp_CreateDate", "vnp_IpAddr", "vnp_OrderInfo"] as const;
/** What VNPay signs in its answer. The page does not say what an absent field counts as, so it counts as empty. */
const SIGNED_ANSWER = ["vnp_ResponseId", "vnp_Command", "vnp_ResponseCode", "vnp_Message", "vnp_TmnCode", "vnp_TxnRef", "vnp_Amount", "vnp_BankCode",
    "vnp_PayDate", "vnp_TransactionNo", "vnp_TransactionType", "vnp_TransactionStatus", "vnp_OrderInfo", "vnp_PromotionCode", "vnp_PromotionAmount"] as const;
type Answer = Readonly<Record<string, unknown>>;
type Query = Record<(typeof SIGNED)[number], string>;

/** Asks VNPay about transactions. An answer that is late, broken or unknown never counts as a yes or a no. */
export class VnPayQueryClient {
    constructor(private readonly config: { url: string; timeoutMs?: number }) {}

    /** Asks about a transaction that does not exist. Only somebody with the right code and secret is told so. */
    async checkMerchant({ tmnCode, hashSecret }: Merchant): Promise<MerchantVerdict> {
        const code = (await this.ask({ tmnCode, hashSecret }, `CHECK${randomUUID().replaceAll("-", "")}`, new Date()))?.vnp_ResponseCode;
        if (code === "91" || code === "00") return "accepted";
        return code === "02" || code === "97" ? "rejected" : "unreachable";
    }

    /** Asks about one payment. `createdAt` is the time it was signed with. */
    async find({ tmnCode, hashSecret }: Merchant, payment: { id: string; createdAt: Date }): Promise<VnPayFinding> {
        const reference = `V2${payment.id}`;
        const answer = await this.ask({ tmnCode, hashSecret }, reference, payment.createdAt);
        const field = (name: string): string => typeof answer?.[name] === "string" || typeof answer?.[name] === "number" ? String(answer[name]) : "";
        const expected = createHmac("sha512", hashSecret).update(SIGNED_ANSWER.map(field).join("|"), "utf8").digest();
        const given = Buffer.from(field("vnp_SecureHash"), "hex");
        if (!answer || given.length !== expected.length || !timingSafeEqual(given, expected) || field("vnp_TmnCode") !== tmnCode
            || field("vnp_TxnRef") !== reference) return { kind: "unknown" };
        if (field("vnp_ResponseCode") === "91") return { kind: "missing" };
        const [amount, status, number] = [field("vnp_Amount"), field("vnp_TransactionStatus"), field("vnp_TransactionNo")];
        const transactionId = /^[1-9]\d{0,14}$/.test(number) ? number : null;
        if (field("vnp_ResponseCode") !== "00" || field("vnp_TransactionType") !== "01" || !/^[1-9]\d{0,9}00$/.test(amount) || !/^\d{2}$/.test(status)
            || (status === "00" && !transactionId)) return { kind: "unknown" };
        return { kind: "found", transactionStatus: status, amount: serializeMoney(amount.slice(0, -2)), transactionId };
    }

    private async ask({ tmnCode, hashSecret }: Merchant, reference: string, transactionDate: Date): Promise<Answer | null> {
        const query: Query = {
            vnp_RequestId: randomUUID().replaceAll("-", ""), vnp_Version: "2.1.0", vnp_Command: "querydr", vnp_TmnCode: tmnCode, vnp_TxnRef: reference,
            vnp_TransactionDate: formatVnPayDate(transactionDate), vnp_CreateDate: formatVnPayDate(new Date()), vnp_IpAddr: "127.0.0.1", vnp_OrderInfo: "Truy van giao dich",
        };
        const signature = createHmac("sha512", hashSecret).update(SIGNED.map((name) => query[name]).join("|"), "utf8").digest("hex");
        try {
            const response = await fetch(this.config.url, {
                method: "POST", redirect: "manual", signal: AbortSignal.timeout(this.config.timeoutMs ?? 10_000),
                headers: { "content-type": "application/json" }, body: JSON.stringify({ ...query, vnp_SecureHash: signature }),
            });
            if (response.status !== 200 || !response.body) { await response.body?.cancel(); return null; }
            const parts: Uint8Array[] = [];
            let size = 0;
            for await (const part of response.body as unknown as AsyncIterable<Uint8Array>) {
                size += part.length;
                if (size > MAX_ANSWER_BYTES) return null;
                parts.push(part);
            }
            const answer = JSON.parse(Buffer.concat(parts).toString("utf8")) as unknown;
            return answer && typeof answer === "object" ? answer as Answer : null;
        } catch (error) {
            reportDependencyFailure("payment.vnpay-query", error);
            return null;
        }
    }
}
