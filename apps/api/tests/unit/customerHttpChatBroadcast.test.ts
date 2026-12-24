import express from "express";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Server as HttpServer } from "node:http";
import type { V2Persistence } from "../../src/database/v2/persistence.js";
import { createConversationV2Router } from "../../src/routes/conversation-v2.js";
import { SequelizeConversationMessageV2Repository } from "../../src/modules/communication-ai/persistence/conversation-message-v2.repository.js";
import { SequelizeV2AccessContextRepository } from "../../src/modules/identity-access/persistence/v2-access-context.repository.js";
import { signV2AccessToken } from "../../src/security/v2-access-token.js";
import { serializeEntityId } from "../../src/shared/contracts/database-scalars.js";

const socket = vi.hoisted(() => ({ emit: vi.fn(), room: vi.fn(), connection: null as ((client: unknown) => void) | null }));
vi.mock("../../src/modules/identity-access/interfaces/http/v2-auth.middleware.js", () => ({
  createV2AuthMiddleware: () => (req: { v2AccessContext?: unknown }, _res: unknown, next: () => void) => {
    req.v2AccessContext = { accountId: "9", storeId: "1", customerId: "7", employeeId: null, grants: [] }; next();
  },
}));
vi.mock("socket.io", () => ({ Server: class {
  use() {}
  on(name: string, callback: (client: unknown) => void) { if (name === "connection") socket.connection = callback; }
  to(room: string) { socket.room(room); return { emit: socket.emit }; }
  close(callback: () => void) { callback(); }
} }));
import { closeV2Socket, initV2Socket } from "../../src/socket-v2.js";

const context = { accountId: "9", storeId: "1", customerId: "7", employeeId: null, grants: [] };
const message = { id: serializeEntityId("22"), conversationId: serializeEntityId("11"), seq: "2", senderType: "customer" as const,
  content: "Customer audit synthetic message", createdAt: "2026-10-23T00:00:00.000Z" };
const handshake = { auth: { token: signV2AccessToken({ version: 2, accountId: "9", customerId: "7", employeeId: null,
  roleGrants: [{ roleCode: "CUSTOMER", scope: { type: "global" } }] }) } };
const persistence = { models: new Map() } as unknown as V2Persistence;
const httpApp = () => {
  const app = express();
  app.use(express.json());
  app.use("/api/v1", createConversationV2Router({ persistence }));
  return app;
};

describe("customer HTTP chat audit", () => {
  beforeEach(async () => {
    socket.emit.mockReset();
    socket.room.mockReset();
    vi.spyOn(SequelizeConversationMessageV2Repository.prototype, "sendCustomerMessage").mockResolvedValue({ kind: "message", message, replayed: false });
    vi.spyOn(SequelizeV2AccessContextRepository.prototype, "findActiveByAccountId").mockResolvedValue(context);
    await initV2Socket({} as HttpServer, persistence);
  });
  afterEach(async () => { await closeV2Socket(); vi.restoreAllMocks(); });

  it("control: a socket send reaches the room broadcaster after persistence", async () => {
    const handlers: Record<string, (payload: unknown) => Promise<void>> = {};
    socket.connection?.({ data: { context }, handshake, on: (event: string, callback: typeof handlers[string]) => { handlers[event] = callback; }, emit: vi.fn() });
    await handlers.sendMessage({ conversationId: "11", clientMessageId: "audit-socket-1", message: message.content });
    expect(socket.emit).toHaveBeenCalledWith("newMessage", expect.objectContaining({ id: "22", message: message.content }));
  });

  it("a successful HTTP send reaches the room broadcaster used by another connected tab", async () => {
    const response = await request(httpApp()).post("/api/v1/message/send/11").send({ clientMessageId: "audit-http-1", message: message.content });
    expect(response.status).toBe(200);
    expect(response.body.DT).toEqual(expect.objectContaining({ id: "22", message: message.content }));
    expect(SequelizeConversationMessageV2Repository.prototype.sendCustomerMessage).toHaveBeenCalledOnce();
    expect(socket.emit).toHaveBeenCalledWith("newMessage", expect.objectContaining({ id: "22", message: message.content }));
    expect(socket.emit).toHaveBeenCalledTimes(1);
    expect(socket.room).toHaveBeenCalledWith("store:1:conversation:11");
  });

  it("does not broadcast an HTTP retry of an already persisted message", async () => {
    vi.mocked(SequelizeConversationMessageV2Repository.prototype.sendCustomerMessage)
      .mockResolvedValueOnce({ kind: "message", message, replayed: true });
    const response = await request(httpApp()).post("/api/v1/message/send/11").send({ clientMessageId: "audit-http-1", message: message.content });
    expect(response.status).toBe(200);
    expect(response.body.DT.replayed).toBe(true);
    expect(socket.emit).not.toHaveBeenCalled();
  });

  it("does not broadcast a rejected write or a conversation owned by someone else", async () => {
    vi.mocked(SequelizeConversationMessageV2Repository.prototype.sendCustomerMessage)
      .mockResolvedValueOnce({ kind: "conversation_not_found" })
      .mockRejectedValueOnce(new Error("Transaction rolled back"));
    const app = httpApp();
    expect((await request(app).post("/api/v1/message/send/12").send({ clientMessageId: "audit-foreign", message: message.content })).status).toBe(404);
    expect((await request(app).post("/api/v1/message/send/11").send({ clientMessageId: "audit-failed", message: message.content })).status).toBe(503);
    expect(socket.emit).not.toHaveBeenCalled();
  });

  it("acknowledges a socket retry only to its sender without a second room broadcast", async () => {
    vi.mocked(SequelizeConversationMessageV2Repository.prototype.sendCustomerMessage)
      .mockResolvedValueOnce({ kind: "message", message, replayed: true });
    const handlers: Record<string, (payload: unknown) => Promise<void>> = {};
    const sender = vi.fn();
    socket.connection?.({ data: { context }, handshake, on: (event: string, callback: typeof handlers[string]) => { handlers[event] = callback; }, emit: sender });
    await handlers.sendMessage({ conversationId: "11", clientMessageId: "audit-socket-1", message: message.content });
    expect(sender).toHaveBeenCalledWith("newMessage", expect.objectContaining({ id: "22" }));
    expect(socket.emit).not.toHaveBeenCalled();
  });
});
