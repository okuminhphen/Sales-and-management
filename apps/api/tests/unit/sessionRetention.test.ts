import type { Sequelize } from "sequelize";
import { afterEach, expect, it, vi } from "vitest";
import { scheduleSessionRetention } from "../../src/modules/store-builder/persistence/session-retention.js";
import { reportDependencyFailure } from "../../src/observability/dependency-failure.js";

vi.mock("../../src/observability/dependency-failure.js", () => ({ reportDependencyFailure: vi.fn() }));
afterEach(() => { vi.useRealTimers(); });

it("retries retention after a failure, never overlaps a slow sweep and waits at shutdown", async () => {
    vi.useFakeTimers();
    const failure = new Error("temporarily offline");
    let finish!: () => void;
    const query = vi.fn().mockRejectedValueOnce(failure)
        .mockImplementation(() => new Promise<void>(resolve => { finish = resolve; }));
    const stop = scheduleSessionRetention({ query } as unknown as Sequelize);
    expect(query).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(59_999);
    expect(reportDependencyFailure).toHaveBeenCalledWith("store_assistant.retention", failure);
    expect(query).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(120_001);
    expect(query).toHaveBeenCalledTimes(2);
    const done = vi.fn();
    const stopped = stop().then(done);
    await vi.advanceTimersByTimeAsync(1);
    expect(done).not.toHaveBeenCalled();
    finish();
    await stopped;
    await vi.advanceTimersByTimeAsync(120_000);
    expect(query).toHaveBeenCalledTimes(2);
});
