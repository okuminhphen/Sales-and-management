import { createServer, type Server as HttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { Server } from "socket.io";
import { io as connect, type Socket } from "socket.io-client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { stopServer } from "../../src/stop-server.js";

const clients: Socket[] = [];
afterEach(() => { for (const client of clients.splice(0)) client.disconnect(); });

/** A server that answers /slow only when it is told to. */
const start = async () => {
    let answer = (): void => undefined;
    let arrived = (): void => undefined;
    const asked = new Promise<void>((resolve) => { arrived = resolve; });
    const http: HttpServer = createServer((request, response) => {
        if (request.url !== "/slow") { response.end("ok"); return; }
        answer = () => { response.end("done"); };
        arrived();
    });
    const io = new Server(http);
    await new Promise<void>((resolve) => http.listen(0, "127.0.0.1", resolve));
    const url = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
    return { http, url, asked, answer: () => answer(), closeSocket: () => new Promise<void>((resolve) => { void io.close(() => resolve()); }) };
};
const chat = async (url: string) => {
    const client = connect(url, { transports: ["websocket"], reconnection: false });
    clients.push(client);
    await new Promise<void>((resolve) => client.once("connect", () => resolve()));
    return client;
};

describe("stopping the API", () => {
    it("does not wait for people who keep a chat open, and lets them reconnect elsewhere", async () => {
        const { http, url, closeSocket } = await start();
        const client = await chat(url);
        const left = new Promise<string>((resolve) => client.once("disconnect", resolve));
        await stopServer(http, closeSocket, 60_000);
        // The browser reconnects by itself after "transport close", but not after "io server disconnect".
        expect(await left).toBe("transport close");
        await expect(fetch(url)).rejects.toThrow();
    });

    it("finishes the request that is under way", async () => {
        const { http, url, asked, answer, closeSocket } = await start();
        await chat(url);
        const slow = fetch(`${url}/slow`).then((response) => response.text());
        await asked;
        const stopped = vi.fn();
        const stopping = stopServer(http, closeSocket, 60_000).then(stopped);
        await new Promise((resolve) => setTimeout(resolve, 50));
        expect(stopped).not.toHaveBeenCalled();
        answer();
        expect(await slow).toBe("done");
        await stopping;
    });

    it("gives up on a request that never ends", async () => {
        const { http, url, asked, closeSocket } = await start();
        const slow = fetch(`${url}/slow`).then(() => "answered", () => "cut off");
        await asked;
        await stopServer(http, closeSocket, 50);
        expect(await slow).toBe("cut off");
    });
});
