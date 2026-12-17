import { EventEmitter } from "node:events";
import { createServer } from "node:http";
import type { RedisClientType } from "@redis/client";
import { expect, it, vi } from "vitest";
import type { V2Persistence } from "../../src/database/v2/persistence.js";
const mocks = vi.hoisted(() => ({
  io: { use: vi.fn(), adapter: vi.fn(), on: vi.fn() }, error: vi.fn(),
}));
vi.mock("socket.io", () => ({ Server: vi.fn(function () { return mocks.io; }) }));
vi.mock("@socket.io/redis-adapter", () => ({ createAdapter: vi.fn(() => ({})) }));
vi.mock("../../src/observability/logger.js", () => ({ logger: { error: mocks.error } }));
import { initV2Socket } from "../../src/socket-v2.js";
it("handles a subscriber disconnect error instead of emitting an unhandled error", async () => {
  const subscriber = Object.assign(new EventEmitter(), { connect: vi.fn(async () => undefined) });
  const publisher = { duplicate: () => subscriber } as unknown as RedisClientType;
  await initV2Socket(createServer(), { models: new Map() } as unknown as V2Persistence, publisher);
  expect(subscriber.listenerCount("error")).toBeGreaterThan(0);
  expect(() => subscriber.emit("error", new Error("Connection reset"))).not.toThrow();
  expect(mocks.error).toHaveBeenCalledWith("socket.redis_subscriber_error", expect.any(Object));
});
