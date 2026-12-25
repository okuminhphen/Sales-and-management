import type { Server } from "node:http";

/**
 * Lets the requests under way finish. Chat connections go first: they never end by themselves, so waiting for them kept the API
 * running until Docker killed it, in the middle of whatever it was doing. Docker does that after 10 seconds.
 */
export const stopServer = async (server: Server, closeSocket: () => Promise<void>, graceMs = 8_000): Promise<void> => {
    const giveUp = setTimeout(() => server.closeAllConnections(), graceMs);
    const closed = new Promise<void>((resolve) => server.close(() => resolve()));
    await closeSocket();
    await closed;
    clearTimeout(giveUp);
};
