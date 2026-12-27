/** Read stored answers only. Use --rescore to compare with the original grades in memory. */
import { readFileSync } from "node:fs";
import type { Usage } from "../../../src/modules/store-builder/application/assistant.contract.js";
import { auditSaved, score, type Request } from "./score.js";
import { briefs, type Brief } from "./briefs.js";

type Row = Pick<Brief, "id" | "solution" | "type"> & {
    request: Request; result?: unknown; checked?: unknown;
    key: string; round: number; ms: number; kind: string; start: number;
    calls: number | null; usage: Usage | null; errors: string[];
};
function summarize(rows: Row[]) {
    const runs = new Map<string, boolean>();
    for (const r of rows) {
        const key = r.id + "-" + r.round;
        runs.set(key, runs.get(key) !== false && !r.errors.length);
    }
    const good = [...runs.values()].filter(Boolean).length;
    return good + "/" + runs.size + " (" + (100 * good / runs.size).toFixed(1) + "%)";
}

const args = process.argv.slice(2);
const rescore = args[0] === "--rescore";
if (rescore) args.shift();
for (const batch of args) {
    if (!/^[a-z0-9-]+$/i.test(batch)) throw new Error("Invalid batch");
    const rows: Row[] = readFileSync(".local-runtime/assistant/" + batch + ".jsonl", "utf8").trim().split("\n").map(line => JSON.parse(line));
    if (rescore) {
        console.log("original", batch, summarize(rows));
        let changed = 0;
        for (const row of rows) {
            if (row.result === undefined || row.errors.some(error => error.startsWith("api:"))) continue;
            const brief = briefs.find(b => b.id === row.id) ?? (await import("./holdout.js")).holdout.find(b => b.id === row.id);
            if (!brief) throw new Error("Unknown brief " + row.id);
            const errors = score(brief, row.request, row.result, { saved: row });
            if (errors.join() !== row.errors.join()) {
                console.log(row.key, row.errors, "=>", errors);
                changed++;
            }
            row.errors = errors;
        }
        console.log("changed steps", changed);
    }
    let violations = 0, reviews = 0, mismatches = 0;
    const counts = new Map<string, number>();
    for (const row of rows) {
        if (row.result === undefined || row.errors.some(error => error.startsWith("api:"))) continue;
        const { errors, review, soft } = auditSaved(row.request, row.result, row.checked);
        if (errors.length) {
            violations++;
            console.log(row.key, "vi phạm", errors.join(", "));
        }
        for (const text of review) console.log(row.key, "cần người đọc", text);
        if (soft.length) console.log(row.key, "lỗi mềm", soft.join(", "));
        for (const feature of soft) counts.set(feature, (counts.get(feature) ?? 0) + 1);
        reviews += review.length;
        mismatches += soft.length;
    }
    console.log("bước vi phạm về chữ", violations, "câu cần người đọc", reviews, "lỗi mềm", mismatches, Object.fromEntries(counts));
    const first = rows[0];
    const day = new Date(first.start).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
    console.log(batch, day, [...new Set(rows.map(r => r.usage?.model))], summarize(rows));
    for (const field of ["solution", "type"] as const) {
        for (const value of new Set(rows.map(r => r[field]))) {
            console.log(value, summarize(rows.filter(r => r[field] === value)));
        }
    }
    for (const kind of ["all", "intake", "options", "refine"]) {
        const group = rows.filter(r => kind === "all" || kind === r.kind);
        if (!group.length) continue;
        const times = group.map(r => r.ms).sort((a, b) => a - b);
        const p = (q: number) => times[Math.ceil(q * times.length) - 1];
        const tokens = (key: "inputTokens" | "outputTokens") => group.reduce((sum, r) => sum + (r.usage?.[key] ?? 0), 0);
        console.log(kind, { n: times.length, p50: p(.5), p95: p(.95), max: p(1),
            input: tokens("inputTokens"), output: tokens("outputTokens"),
            unknownUsage: group.filter(r => r.usage?.inputTokens == null || r.usage.outputTokens == null).length,
            calls: group.reduce((sum, r) => sum + (r.calls ?? 0), 0), unknownCalls: group.filter(r => r.calls == null).length });
    }
    for (const r of rows) if (r.errors.length) console.log(r.key, r.errors.join(", "));
}
