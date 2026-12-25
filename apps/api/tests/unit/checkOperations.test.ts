import { describe, expect, it, vi } from "vitest";
import { checkOperations } from "../../src/database/v2/check-operations.js";

const run = async (read: Parameters<typeof checkOperations>[0]) => {
    const log = { info: vi.fn(), error: vi.fn() };
    return { exit: await checkOperations(read, log), log };
};
const late = { code: "payments_unclear_for_an_hour", count: "2", alert: true };
const work = { code: "open_orders", count: "40", alert: false };

describe("checking a running platform", () => {
    it("stays quiet while only daily work is open", async () => {
        const { exit, log } = await run(async () => [{ ...late, count: "0" }, work]);
        expect(exit).toBe(0);
        expect(log.error).not.toHaveBeenCalled();
        expect(log.info).toHaveBeenCalledWith("operations.checked", { open_orders: 40 });
    });

    it("names each case that needs a person and how many there are", async () => {
        const { exit, log } = await run(async () => [late, work]);
        expect(exit).toBe(1);
        expect(log.error).toHaveBeenCalledExactlyOnceWith("operations.attention_needed", { payments_unclear_for_an_hour: 2 });
    });

    it("does not mistake a database it cannot read for a platform that is fine or has cases", async () => {
        const { exit, log } = await run(async () => { throw new Error("password of sales_app is wrong"); });
        expect(exit).toBe(2);
        expect(log.error).toHaveBeenCalledExactlyOnceWith("operations.check_failed", { errorName: "Error" });
    });
});
