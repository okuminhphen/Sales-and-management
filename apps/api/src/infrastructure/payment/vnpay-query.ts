import { createHmac, randomUUID } from "node:crypto";
import type { Merchant, MerchantVerdict } from "../../modules/payment/application/payment-config.service.js";
import { reportDependencyFailure } from "../../observability/dependency-failure.js";
import { formatVnPayDate } from "./vnpay-gateway-v2.js";

const MAX_ANSWER_BYTES = 64 * 1024;
/** What VNPay signs in a query, in this order: https://sandbox.vnpayment.vn/apis/docs/truy-van-hoan-tien/querydr&refund.html */
const SIGNED = ["vnp_RequestId", "vnp_Version", "vnp_Command", "vnp_TmnCode", "vnp_TxnRef", "vnp_TransactionDate",
    "vnp_CreateDate", "vnp_IpAddr", "vnp_OrderInfo"] as const;
type Query = Record<(typeof SIGNED)[number], string>;

/** Asks VNPay about transactions. An answer that is late, broken or unknown never counts as a yes or a no. */
export class VnPayQueryClient {
    constructor(private readonly config: { url: string; timeoutMs?: number }) {}

    /** Asks about a transaction that does not exist. Only somebody with the right code and secret is told so. */
    async checkMerchant({ tmnCode, hashSecret }: Merchant): Promise<MerchantVerdict> {
        const requestId = randomUUID().replaceAll("-", "");
        const now = formatVnPayDate(new Date());
        const code = await this.ask({
            vnp_RequestId: requestId, vnp_Version: "2.1.0", vnp_Command: "querydr", vnp_TmnCode: tmnCode,
            vnp_TxnRef: `CHECK${requestId}`, vnp_TransactionDate: now, vnp_CreateDate: now, vnp_IpAddr: "127.0.0.1",
            vnp_OrderInfo: "Kiem tra ket noi",
        }, hashSecret);
        if (code === "91" || code === "00") return "accepted";
        return code === "02" || code === "97" ? "rejected" : "unreachable";
    }

    private async ask(query: Query, hashSecret: string): Promise<string | null> {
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
            const answer = JSON.parse(Buffer.concat(parts).toString("utf8")) as { vnp_ResponseCode?: unknown } | null;
            return typeof answer?.vnp_ResponseCode === "string" ? answer.vnp_ResponseCode : null;
        } catch (error) {
            reportDependencyFailure("payment.vnpay-query", error);
            return null;
        }
    }
}
