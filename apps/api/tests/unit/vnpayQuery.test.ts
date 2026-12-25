import { createHmac } from "node:crypto";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { VnPayQueryClient } from "../../src/infrastructure/payment/vnpay-query.js";

const merchant = { tmnCode: "NEPNHA01", hashSecret: "a-secret-for-tests-only" };
let server: Server | undefined;
const answer = async (respond: (body: Record<string, string>, request: IncomingMessage) => { status?: number; body: string }) => {
    const seen: Record<string, string>[] = [];
    server = createServer(async (request, response) => {
        const chunks: Buffer[] = [];
        for await (const chunk of request) chunks.push(chunk as Buffer);
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, string>;
        seen.push(body);
        const { status = 200, body: text } = respond(body, request);
        response.writeHead(status, { "content-type": "application/json" }).end(text);
    });
    await new Promise<void>((ready) => server!.listen(0, "127.0.0.1", ready));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/merchant_webapi/api/transaction`;
    return { seen, client: new VnPayQueryClient({ url, timeoutMs: 300 }) };
};
const code = (vnp_ResponseCode: string) => () => ({ body: JSON.stringify({ vnp_ResponseCode, vnp_Message: "x" }) });

afterEach(() => new Promise<void>((done) => { if (server) server.close(() => done()); else done(); server = undefined; }));

describe("VnPayQueryClient.checkMerchant", () => {
    it("asks about a transaction that does not exist, signed the way VNPay documents it", async () => {
        const { seen, client } = await answer(code("91"));
        expect(await client.checkMerchant(merchant)).toBe("accepted");
        const [asked] = seen as [Record<string, string>];
        expect(asked).toMatchObject({ vnp_Version: "2.1.0", vnp_Command: "querydr", vnp_TmnCode: merchant.tmnCode });
        expect(asked.vnp_RequestId).toMatch(/^[A-Za-z0-9]{1,32}$/);
        expect(asked.vnp_CreateDate).toMatch(/^\d{14}$/);
        const signed = ["RequestId", "Version", "Command", "TmnCode", "TxnRef", "TransactionDate", "CreateDate", "IpAddr", "OrderInfo"]
            .map((name) => asked[`vnp_${name}`]).join("|");
        expect(asked.vnp_SecureHash).toBe(createHmac("sha512", merchant.hashSecret).update(signed, "utf8").digest("hex"));
        expect(JSON.stringify(asked)).not.toContain(merchant.hashSecret);
    });

    it("never asks twice with the same request id", async () => {
        const { seen, client } = await answer(code("91"));
        await client.checkMerchant(merchant); await client.checkMerchant(merchant);
        expect(new Set(seen.map(({ vnp_RequestId }) => vnp_RequestId)).size).toBe(2);
    });

    it.each(["02", "97"])("says no when VNPay answers %s", async (refusal) => {
        const { client } = await answer(code(refusal));
        expect(await client.checkMerchant(merchant)).toBe("rejected");
    });

    it.each(["03", "94", "99", ""])("does not decide on answer %s", async (unclear) => {
        const { client } = await answer(code(unclear));
        expect(await client.checkMerchant(merchant)).toBe("unreachable");
    });

    it("does not decide when the answer is an error page, nonsense, a redirect, too long or too late", async () => {
        for (const respond of [() => ({ status: 500, body: "{\"vnp_ResponseCode\":\"91\"}" }), () => ({ body: "<html>" }), () => ({ body: "null" }),
            () => ({ status: 302, body: "" }), () => ({ body: JSON.stringify({ vnp_ResponseCode: "91", pad: "x".repeat(100_000) }) })]) {
            const { client } = await answer(respond);
            expect(await client.checkMerchant(merchant)).toBe("unreachable");
            await new Promise<void>((done) => server!.close(() => done())); server = undefined;
        }
        const silent = createServer(() => { /* never answers */ });
        await new Promise<void>((ready) => silent.listen(0, "127.0.0.1", ready));
        expect(await new VnPayQueryClient({ url: `http://127.0.0.1:${(silent.address() as AddressInfo).port}`, timeoutMs: 100 }).checkMerchant(merchant)).toBe("unreachable");
        silent.closeAllConnections(); silent.close();
    });
});

describe("VnPayQueryClient.find", () => {
    const payment = { id: "41", createdAt: new Date("2026-12-26T02:03:04.000Z") };
    const fields = { vnp_ResponseId: "r1", vnp_Command: "querydr", vnp_ResponseCode: "00", vnp_Message: "ok", vnp_TmnCode: merchant.tmnCode, vnp_TxnRef: "V241",
        vnp_Amount: "30000000", vnp_BankCode: "NCB", vnp_PayDate: "20261226091000", vnp_TransactionNo: "14000001", vnp_TransactionType: "01", vnp_TransactionStatus: "00", vnp_OrderInfo: "x" };
    const says = (over: Record<string, string> = {}, secret = merchant.hashSecret) => () => {
        const all: Record<string, string> = { ...fields, ...over };
        const text = ["ResponseId", "Command", "ResponseCode", "Message", "TmnCode", "TxnRef", "Amount", "BankCode", "PayDate", "TransactionNo", "TransactionType",
            "TransactionStatus", "OrderInfo", "PromotionCode", "PromotionAmount"].map((name) => all[`vnp_${name}`] ?? "").join("|");
        return { body: JSON.stringify({ ...all, vnp_SecureHash: createHmac("sha512", secret).update(text, "utf8").digest("hex") }) };
    };

    it("asks about one payment with the time it was signed, and reads what became of it", async () => {
        const { seen, client } = await answer(says());
        expect(await client.find(merchant, payment)).toEqual({ kind: "found", transactionStatus: "00", amount: "300000.0000", transactionId: "14000001" });
        expect(seen[0]).toMatchObject({ vnp_TxnRef: "V241", vnp_TransactionDate: "20261226090304", vnp_TmnCode: merchant.tmnCode });
    });

    it("knows that there is no such payment", async () => {
        const { client } = await answer(says({ vnp_ResponseCode: "91", vnp_Amount: "", vnp_TransactionNo: "", vnp_TransactionStatus: "" }));
        expect(await client.find(merchant, payment)).toEqual({ kind: "missing" });
    });

    it.each([["another secret", {}, "somebody-elses-secret"], ["another shop", { vnp_TmnCode: "OTHER001" }], ["another payment", { vnp_TxnRef: "V242" }], ["a refund", { vnp_TransactionType: "02" }],
        ["no amount", { vnp_Amount: "" }], ["an unknown code", { vnp_ResponseCode: "99" }], ["a repeated question", { vnp_ResponseCode: "94" }],
        ["paid without a number", { vnp_TransactionNo: "0" }]] as [string, Record<string, string>, string?][])("believes nothing about %s", async (_name, over, secret) => {
        const { client } = await answer(says(over, secret));
        expect(await client.find(merchant, payment)).toEqual({ kind: "unknown" });
    });
});
