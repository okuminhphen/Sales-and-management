import { describe, expect, it } from "vitest";
import { compareRestore, compareTotals, compareUpgrade, type Fingerprint } from "../../src/database/v2/reconcile.js";

const orders = (over: Partial<Fingerprint[string]> = {}): Fingerprint => ({
    orders: { rows: "2", lastId: "9", columns: { id: "1", total_amount: "77" }, ...over },
});

describe("comparing a database with its copy", () => {
    it("accepts a copy that holds the same values", () => {
        expect(compareRestore(orders(), orders())).toEqual([]);
    });

    it("names what a restore lost or changed", () => {
        expect(compareRestore(orders(), {})).toEqual(["orders: missing"]);
        expect(compareRestore({}, orders())).toEqual(["orders: unexpected"]);
        expect(compareRestore(orders(), orders({ rows: "1" }))).toEqual(["orders: 2 rows became 1"]);
        expect(compareRestore(orders(), orders({ lastId: "2" }))).toEqual(["orders: the id counter went back from 9 to 2"]);
        // Counters stand outside a snapshot, so a sale during the backup may push one on.
        expect(compareRestore(orders(), orders({ lastId: "10" }))).toEqual([]);
        expect(compareRestore(orders(), orders({ columns: { id: "1", total_amount: "78" } }))).toEqual(["orders.total_amount: values differ"]);
    });

    it("lets an upgrade add and drop, and lists what it rewrote", () => {
        const before = orders({ columns: { id: "1", total_amount: "77", size_name: "5" } });
        const after = { ...orders({ columns: { id: "1", total_amount: "78", store_id: "3" } }), stores: { rows: "1", lastId: "1", columns: {} } };
        expect(compareUpgrade(before, after)).toEqual(["orders.size_name: dropped", "orders.total_amount: values differ"]);
        expect(compareUpgrade(orders(), {})).toEqual(["orders: dropped"]);
        expect(compareUpgrade(orders(), orders({ rows: "3" }))).toEqual(["orders: 2 rows became 3"]);
    });

    it("fails on any total that moved, appeared or went away", () => {
        const total = (amount: string) => [{ topic: "orders", key: "completed", rows: "1", amount }];
        expect(compareTotals(total("5"), total("5"))).toEqual([]);
        expect(compareTotals(total("5"), total("6"))).toEqual(["orders completed: 1 / 5 became 1 / 6"]);
        expect(compareTotals(total("5"), [])).toEqual(["orders completed: 1 / 5 became nothing"]);
        expect(compareTotals([], total("5"))).toEqual(["orders completed: nothing became 1 / 5"]);
    });
});
