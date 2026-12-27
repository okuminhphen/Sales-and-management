/** Manual only. Start from the repository root, one process per AI service. */
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import { usage } from "../../../src/modules/store-builder/application/assistant.contract.js";
import { briefs } from "./briefs.js";
import { score, steps } from "./score.js";

const [batch, count, filter = "all"] = process.argv.slice(2);
const repeat = Number(count);
const cases = filter === "holdout" ? (await import("./holdout.js")).holdout
    : briefs.filter(b => filter === "all" || filter.split(",").includes(b.id));
if (!/^[a-z0-9-]+$/i.test(batch ?? "") || !Number.isSafeInteger(repeat) || repeat < 1 || !cases.length)
    throw new Error("run.ts <batch> <N> [all|F1,E2|holdout]");

const dir = ".local-runtime/assistant";
mkdirSync(dir, { recursive: true });
const output = dir + "/" + batch + ".jsonl";
const ledger = dir + "/calls.log";
const lines = (file: string) => existsSync(file) ? readFileSync(file, "utf8").trim().split("\n").filter(Boolean) : [];
const done = new Set(lines(output).map(line => JSON.parse(line).key));
const token = readFileSync(".local-runtime/codex/ai-token.txt", "utf8").trim();
const calls = lines(ledger).map(Number);
let next = (calls.at(-1) ?? 0) + 16_000;
for (let round = 1; round <= repeat; round++) {
    for (const b of cases) {
        for (const request of steps(b)) {
            const kind = "kind" in request ? request.kind : "intake";
            const key = [b.id, round, kind].join("-");
            if (done.has(key)) continue;
            // Reserve the first call, one 503 retry and one repair, even when the header is missing.
            if (calls.length + 3 > 400) throw new Error("Gemini budget");
            await sleep(Math.max(0, next - Date.now(), (calls.at(-6) ?? 0) + 61_000 - Date.now()));
            if (existsSync(dir + "/pause")) throw new Error("Paused before " + key);
            const start = Date.now();
            next = start + 16_000;
            const path = kind === "intake" ? "intake" : "propose";
            const response = await fetch("http://127.0.0.1:8010/internal/store-builder/" + path, {
                method: "POST", redirect: "error", signal: AbortSignal.timeout(44_000),
                headers: { "Content-Type": "application/json", "X-Service-Token": token },
                body: JSON.stringify(request),
            });
            const data = z.object({
                result: z.unknown().optional(), usage: usage.optional(),
                detail: z.object({ code: z.string(), usage: usage.nullable() }).optional(),
            }).parse(await response.json());
            const ms = Date.now() - start;
            const n = Number(response.headers.get("X-Model-Calls"));
            if (!response.ok && ![429, 502, 503, 504].includes(response.status)) throw new Error("Check AI service and counter: HTTP " + response.status);
            for (let i = 0; i < (n || 3); i++) {
                calls.push(Date.now());
                appendFileSync(ledger, calls.at(-1) + "\n");
            }
            let checked: unknown;
            const errors = response.ok ? score(b, request, data.result, { record: result => { checked = result; } }) : [data.detail?.code ?? "HTTP " + response.status];
            const row = { key, id: b.id, round, kind, solution: b.solution, type: b.type, start, ms, calls: n || null,
                usage: usage.nullable().parse(data.usage ?? data.detail?.usage ?? null), request, result: data.result, checked, errors };
            appendFileSync(output, JSON.stringify(row) + "\n");
            console.log(key, ms, calls.length, errors.join(",") || "ok");
            // The service also maps provider failures (including quota errors) to 503.
            if ([429, 503].includes(response.status)) {
                await sleep(Math.max(65, Number(response.headers.get("Retry-After")) || 0) * 1000);
            }
        }
    }
}
