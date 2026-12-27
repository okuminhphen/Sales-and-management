import { randomUUID } from "node:crypto";
import type { Server as HttpServer } from "node:http";
import { isDeepStrictEqual } from "node:util";
import type { RedisClientType } from "@redis/client";
import { createAdapter } from "@socket.io/redis-adapter";
import { QueryTypes } from "sequelize";
import { Server, type Socket } from "socket.io";
import { env } from "./config/env.js";
import type { V2Persistence } from "./database/v2/persistence.js";
import { ConversationMessageV2Service, type MessageViewV2 } from "./modules/communication-ai/application/conversation-message-v2.service.js";
import { SequelizeConversationMessageV2Repository } from "./modules/communication-ai/persistence/conversation-message-v2.repository.js";
import type { V2AccessContext } from "./modules/identity-access/application/access-context.js";
import { SequelizeV2AccessContextRepository } from "./modules/identity-access/persistence/v2-access-context.repository.js";
import type { StoreScope } from "./modules/stores/application/store-scope.js";
import { verifyV2AccessToken } from "./security/v2-access-token.js";
import { serializeEntityId } from "./shared/contracts/database-scalars.js";
import { logger } from "./observability/logger.js";

interface MessagePayload { conversationId: number | string; message: string; clientMessageId?: string }
interface ClientEvents {
    join: (conversationId: number | string) => void;
    leave: (conversationId: number | string) => void;
    joinPayment: (orderId: number | string) => void;
    leavePayment: (orderId: number | string) => void;
    sendMessage: (payload: MessagePayload) => void;
}
interface ServerEvents {
    session_expired: () => void;
    newMessage: (message: unknown) => void;
    "payment-success": (payload: unknown) => void;
    socketError: (payload: { code: string; message: string }) => void;
}
/** What the connection was allowed to do when it opened. It belongs to exactly one shop. */
interface SocketData { context: V2AccessContext }
type SocketServer = Server<ClientEvents, ServerEvents, Record<string, never>, SocketData>;
type ClientSocket = Socket<ClientEvents, ServerEvents, Record<string, never>, SocketData>;

/** Longest time a connection keeps receiving after its account lost access. */
const RECHECK_MS = 30_000;

let io: SocketServer | undefined;
let subscriber: RedisClientType | undefined;
let recheckTimer: NodeJS.Timeout | undefined;

const conversationRoom = (scope: StoreScope, id: string): string => `store:${scope.storeId}:conversation:${id}`;
const orderRoom = (scope: StoreScope, id: string): string => `store:${scope.storeId}:order:${id}`;

/** Socket subscribers receive the exact public chat-message view returned by REST. */
export const displaySocketMessage = (message: MessageViewV2) => ({
    id: message.id,
    conversationId: message.conversationId,
    seq: message.seq,
    senderType: message.senderType,
    message: message.content,
    createdAt: message.createdAt,
});

/** Only the shared writer calls this with an authorized, committed new message. */
export const publishCommittedConversationMessage = (scope: StoreScope, message: MessageViewV2): void => {
    io?.to(conversationRoom(scope, message.conversationId)).emit("newMessage", displaySocketMessage(message));
};

const tokenFromCookie = (cookieHeader: string | undefined): string | undefined => {
    if (!cookieHeader) return undefined;
    for (const part of cookieHeader.split(";")) {
        const [name, ...valueParts] = part.trim().split("=");
        if (name === "token") return decodeURIComponent(valueParts.join("="));
    }
    return undefined;
};

/** The access token of a connection, if it is still valid. */
const claimsOf = (socket: ClientSocket) => {
    const handshakeToken: unknown = socket.handshake.auth.token;
    try {
        const token = typeof handshakeToken === "string" ? handshakeToken : tokenFromCookie(socket.request.headers.cookie);
        return token ? verifyV2AccessToken(token) : null;
    } catch { return null; }
};

const customerOwns = async (
    persistence: V2Persistence,
    context: V2AccessContext,
    table: "conversations" | "orders",
    id: string,
): Promise<boolean> => {
    if (!context.customerId) return false;
    const rows = await persistence.sequelize.query<{ id: unknown }>(
        `SELECT id FROM ${table} WHERE id = ? AND store_id = ? AND customer_id = ?`,
        { replacements: [id, context.storeId, context.customerId], type: QueryTypes.SELECT },
    );
    return rows.length === 1;
};

/**
 * V2 Socket boundary: every command rehydrates authorization and persists before emitting.
 * An open connection is checked again every `recheckMs` and ended when its access changed.
 */
export const initV2Socket = async (
    httpServer: HttpServer,
    persistence: V2Persistence,
    publisher?: RedisClientType,
    { recheckMs = RECHECK_MS }: { recheckMs?: number } = {},
): Promise<SocketServer> => {
    const contexts = new SequelizeV2AccessContextRepository(persistence);
    const messages = new ConversationMessageV2Service({
        repository: new SequelizeConversationMessageV2Repository(persistence),
        publishCommittedMessage: publishCommittedConversationMessage,
    });
    const server: SocketServer = new Server<ClientEvents, ServerEvents, Record<string, never>, SocketData>(httpServer, {
        cors: { origin: env.FRONTEND_URL.split(",").map((origin) => origin.trim()), credentials: true },
    });
    io = server;
    /** Access of the connection in the shop it named, or in happyshop when it named none. Null when there is none. */
    const authorize = async (socket: ClientSocket): Promise<V2AccessContext | null> => {
        const claims = claimsOf(socket);
        // A shop that is named but malformed resolves to nothing, never to happyshop.
        return claims && contexts.findActiveByAccountId(claims.accountId, socket.handshake.auth.storeId as string | undefined);
    };
    server.use((socket, next) => {
        authorize(socket).then((context) => {
            if (!context) return next(new Error("UNAUTHORIZED"));
            socket.data.context = context;
            next();
        }, (error: unknown) => {
            logger.error("socket.authorization_unavailable", { error });
            next(new Error("AUTHORIZATION_UNAVAILABLE"));
        });
    });
    if (publisher) {
        subscriber = publisher.duplicate();
        subscriber.on("error", error => logger.error("socket.redis_subscriber_error", { error }));
        await subscriber.connect();
        server.adapter(createAdapter(publisher, subscriber));
    }
    const end = (socket: ClientSocket, reason: "session_expired" | "access_changed"): void => {
        const { accountId, storeId } = socket.data.context;
        logger.info("socket.ended", { accountId, storeId, reason });
        if (reason === "session_expired") socket.emit("session_expired");
        socket.disconnect(true);
    };
    /** Comparing the whole context covers every way to lose access, so no revoking code has to know about sockets. */
    const endRevokedConnections = async (): Promise<void> => {
        const current = new Map<string, V2AccessContext | null>();
        // Expiry needs no database, so it still applies while the database is down.
        const open = [...server.sockets.sockets.values()].filter((socket) => {
            const valid = claimsOf(socket) !== null;
            if (!valid) end(socket, "session_expired");
            return valid;
        });
        const failures: unknown[] = [];
        for (const socket of open) {
            const { context } = socket.data;
            const key = `${context.accountId}:${context.storeId}`;
            try {
                if (!current.has(key)) current.set(key, await contexts.findActiveByAccountId(context.accountId, context.storeId));
                if (!isDeepStrictEqual(current.get(key), context)) end(socket, "access_changed");
            } catch (error) {
                // Only committed messages are sent, so a database that is down has nothing to leak. The next round tries again.
                failures.push(error);
            }
        }
        if (failures.length > 0) logger.error("socket.recheck_failed", { error: failures[0], connections: failures.length });
    };
    let rechecking = false;
    recheckTimer = setInterval(() => {
        if (rechecking) return;
        rechecking = true;
        void endRevokedConnections().finally(() => { rechecking = false; });
    }, recheckMs);
    recheckTimer.unref();
    server.on("connection", (socket) => {
        socket.on("join", async (rawId) => {
            try {
                const conversationId = serializeEntityId(rawId);
                const context = await authorize(socket);
                if (context && await customerOwns(persistence, context, "conversations", conversationId)) {
                    await socket.join(conversationRoom(context, conversationId));
                    return;
                }
            } catch { /* invalid identifiers are unauthorized */ }
            socket.emit("socketError", { code: "FORBIDDEN_CONVERSATION", message: "You cannot access this conversation" });
        });
        socket.on("leave", (rawId) => {
            try { void socket.leave(conversationRoom(socket.data.context, serializeEntityId(rawId))); } catch { /* no room to leave */ }
        });
        socket.on("joinPayment", async (rawId) => {
            try {
                const orderId = serializeEntityId(rawId);
                const context = await authorize(socket);
                if (context && await customerOwns(persistence, context, "orders", orderId)) {
                    await socket.join(orderRoom(context, orderId));
                    return;
                }
            } catch { /* invalid identifiers are unauthorized */ }
            socket.emit("socketError", { code: "FORBIDDEN_ORDER", message: "You cannot subscribe to this order" });
        });
        socket.on("leavePayment", (rawId) => {
            try { void socket.leave(orderRoom(socket.data.context, serializeEntityId(rawId))); } catch { /* no room to leave */ }
        });
        socket.on("sendMessage", async (payload) => {
            try {
                const context = await authorize(socket);
                if (!context || !payload || typeof payload !== "object") throw new Error("unauthorized");
                const result = await messages.sendOwn(context, {
                    conversationId: payload.conversationId,
                    clientMessageId: payload.clientMessageId ?? `socket:${randomUUID()}`,
                    content: payload.message,
                });
                if (result.kind === "message") {
                    // Fresh messages were broadcast once by the shared writer.
                    // A retry still acknowledges its sender without replaying to all tabs.
                    if (result.replayed) socket.emit("newMessage", displaySocketMessage(result.message));
                    return;
                }
            } catch { /* fail closed without exposing database details */ }
            socket.emit("socketError", { code: "MESSAGE_REJECTED", message: "Message could not be persisted" });
        });
    });
    return server;
};

export const closeV2Socket = async (): Promise<void> => {
    clearInterval(recheckTimer);
    // The adapter still unsubscribes while the server closes, so its connection goes last.
    if (io) await new Promise<void>((resolve) => io?.close(() => resolve()));
    if (subscriber?.isOpen) await subscriber.quit();
    subscriber = undefined;
    io = undefined;
};
