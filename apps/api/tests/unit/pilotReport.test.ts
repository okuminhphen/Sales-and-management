import { describe, expect, it } from "vitest";
import { parsePilotArgs } from "../../src/database/v2/pilot.js";
import { pilotReport, pilotTable, type Shop } from "../../src/database/v2/pilot-report.js";

const asOf = new Date("2026-12-28T00:00:00+07:00");
const ago = (days: number, plus = 0) => new Date(+asOf - days * 86_400_000 + plus);
const shop = (created: Date, published: Date | null): Shop =>
    ({ solution: "general", created, published, visits: null, checkouts: null, onlineOrders: 0, completed: null, draft: null, source: null });

describe("pilot:report", () => {
    it("accepts both ends of a single Vietnamese day and normalizes exclusions", () => {
        expect(parsePilotArgs(["--from", "2024-02-29", "--to", "2024-02-29", "--exclude", "Abc,shop-2", "--json"]))
            .toMatchObject({ json: true, from: "2024-02-29", to: "2024-02-29", exclude: ["abc", "shop-2"] });
    });

    it.each([
        ["--from 2026-02-29"], ["--to 2026-1-01"], ["--from 2026-01-02 --to 2026-01-01"], ["--exclude a,,b"],
        ["--exclude abc,x/y"], ["--exclude a--b"], ["--json=yes"], ["--to"], ["--other"], ["--json --json"], ["abc"],
    ])("rejects %s", args => expect(() => parsePilotArgs(args.split(" "))).toThrow(/--/));

    it("includes exact ages and waits for the full observation period even with early success", () => {
        const shops = [shop(ago(1), null)];
        shops.push(shop(ago(1, 1), ago(0)), { ...shop(ago(15), ago(14)), completed: asOf },
            { ...shop(ago(15), ago(14, 1)), completed: asOf });
        const { total } = pilotReport({ asOf, shops, sessions: [], runs: [] });
        expect(total.opening).toMatchObject({ numerator: 1, denominator: 3, waiting: 1 });
        expect(total.orders).toMatchObject({ numerator: 1, denominator: 1, waiting: 2 });
    });

    it("pools individual times, counts known usage and never prints an arbitrary error code", () => {
        const runs = Array.from({ length: 20 }, (_, i) => ({
            solution: "fashion" as const, kind: "options" as const, status: i ? "succeeded" : "failed",
            error: i ? null : "private-value", asked: i === 2, duration: (20 - i) * 1000, input: 7, output: i ? 1 : null,
        }));
        const report = pilotReport({ asOf, shops: [], sessions: [], runs });
        expect(report.total.runs).toMatchObject({ succeeded: 19, failed: 1, asked: 1, medianMs: 10500,
            p95Ms: 19000, inputTokens: 140, outputTokens: 19, errors: { OTHER: 1 } });
        expect(JSON.stringify(report) + pilotTable(report)).not.toContain("private-value");
    });

    it("shows draft minutes and run seconds to one decimal, keeping milliseconds in JSON", () => {
        const shops = (["agent", "manual"] as const).map(source => ({
            ...shop(ago(1), null), source, draft: ago(1, 966154),
        }));
        const report = pilotReport({ asOf, shops, sessions: [], runs: [1876, 2000].map(duration => ({
            solution: "general", kind: "options", status: "succeeded", error: null, asked: false, duration, input: 1, output: 1,
        })) });
        const table = pilotTable(report);
        for (const label of ["Giữ nháp đầu", "Trợ lý", "Tự làm"])
            expect(table.split("\n").find(line => line.trimStart().startsWith(label))).toContain("16,1 phút");
        expect(table).toMatch(/Thời gian · trung vị\s+1,9 s/);
        expect(table).toMatch(/Thời gian · p95\s+2,0 s/);
        expect(table).toMatch(/Riêng tạo phương án · p95\s+2,0 s/);
        expect(JSON.parse(JSON.stringify(report)).total).toMatchObject({
            drafts: { medianMs: 966154 }, runs: { medianMs: 1938, p95Ms: 2000 },
        });
    });

    it("pools counts instead of averaging percentages and leaves missing groups unknown", () => {
        const base = shop(ago(2), ago(1));
        const report = pilotReport({ asOf, sessions: [], runs: [], shops: [
            { ...base, visits: 9, checkouts: 8, onlineOrders: 2 },
            { ...base, visits: 4, checkouts: 2, onlineOrders: 3 },
            { ...base, solution: "fashion", visits: 2, checkouts: 0, onlineOrders: 1 },
        ] });
        expect(report.solutions.general.traffic).toEqual({ visits: 13, checkouts: 10, onlineOrders: 5, abandonmentPercent: 50 });
        expect(report.solutions.fashion.traffic.abandonmentPercent).toBeNull();
        expect(report.solutions.furniture.traffic.visits).toBeNull();
        expect(report.total.traffic.abandonmentPercent).toBe(40);
        expect(pilotTable(report)).toContain("40%");
    });

    it("shows all solutions, targets and missing measurements even without shops", () => {
        const report = pilotReport({ asOf, shops: [], sessions: [], runs: [] });
        expect(Object.keys(report.solutions)).toEqual(["fashion", "electronics", "furniture", "general"]);
        expect(report.total.sessions).toMatchObject({ numerator: 0, denominator: 0, percent: null });
        for (const output of [JSON.stringify(report), pilotTable(report)]) {
            expect(output).toContain("đơn tạo trước lúc bật đếm");
            for (const part of ["chưa đủ dữ liệu", "chưa ghi nhận", "7 ngày", "gần đúng", "16/20", "60%", "50%", "5 phút"])
                expect(output).toContain(part);
            expect(output).not.toMatch(/NaN|Infinity|undefined/);
        }
    });
});
