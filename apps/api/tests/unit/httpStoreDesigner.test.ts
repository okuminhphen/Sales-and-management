import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ProposeRequest } from "../../src/modules/store-builder/application/assistant.contract.js";
import { HttpStoreDesigner } from "../../src/modules/store-builder/infrastructure/http-store-designer.js";

const usage = { model: "fake-model", inputTokens: 10, outputTokens: 5 };
describe("calling the private AI service", () => {
    let server: Server, designer: HttpStoreDesigner;
    let reply: { status: number; body: unknown } | null;
    let seen: { url?: string; token?: string | string[]; id?: string | string[]; body: string }[];
    beforeEach(async () => {
        seen = [];
        server = createServer((request, response) => {
            let body = "";
            request.on("data", (part) => { body += part; });
            request.on("end", () => {
                seen.push({ url: request.url, token: request.headers["x-service-token"], id: request.headers["x-request-id"], body });
                if (reply) response.writeHead(reply.status, { "Content-Type": "application/json" }).end(JSON.stringify(reply.body));
            });
        });
        await new Promise<void>((done) => { server.listen(0, "127.0.0.1", done); });
        designer = new HttpStoreDesigner({ url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, token: "service-token", timeoutMs: 200 });
    });
    afterEach(async () => { server.closeAllConnections(); await new Promise((done) => server.close(done)); });

    it("preserves token usage when rejecting unsafe intake copy", async () => {
        const result = { outcome: "suggestion", industryCode: "furniture", name: null, reason: "Giá rẻ" };
        reply = { status: 200, body: { result, usage } };
        await expect(designer.intake("Bàn ghế")).rejects.toMatchObject({ code: "INVALID_PROPOSAL", usage });
    });

    it("sends the service token and the request id and reads the answer", async () => {
        const result = { outcome: "suggestion", industryCode: "furniture", name: null, reason: "Bán bàn ghế." };
        reply = { status: 200, body: { result, usage } };
        await expect(designer.intake("Bán bàn ghế", "request-1")).resolves.toEqual({ result, usage });
        expect(seen).toEqual([{ url: "/internal/store-builder/intake", token: "service-token", id: "request-1", body: JSON.stringify({ description: "Bán bàn ghế" }) }]);
        reply = { status: 200, body: { result: { anything: true }, usage } };
        await expect(designer.propose({ kind: "options" } as ProposeRequest, "design-run-1")).resolves.toEqual({ result: { anything: true }, usage });
    });
    it.each([
        ["what the service says", { status: 504, body: { detail: { code: "TIMEOUT", usage } } }, { code: "TIMEOUT", usage }],
        ["a refused token", { status: 401, body: { detail: "Unauthorized" } }, { code: "ASSISTANT_UNAVAILABLE", usage: null }],
        ["no answer in time", null, { code: "TIMEOUT", usage: null }],
        ["an answer of another shape", { status: 200, body: { result: { outcome: "publish" }, usage } }, { code: "INVALID_PROPOSAL", usage: null }],
    ])("reports %s and calls once", async (_name, answer, expected) => {
        reply = answer;
        await expect(designer.intake("Bán áo")).rejects.toMatchObject(expected);
        expect(seen).toHaveLength(1);
    });
    it("reports a service that is not there", async () => {
        const away = new HttpStoreDesigner({ url: "http://127.0.0.1:1", token: "x" });
        await expect(away.intake("Bán áo")).rejects.toMatchObject({ code: "ASSISTANT_UNAVAILABLE" });
    });
});
