import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { z } from "zod";
import { pilotReport, pilotTable } from "./pilot-report.js";
import { readPilot } from "./read-pilot.js";

class UsageError extends Error {}

export function parsePilotArgs(args: string[]) {
    const usage = "Cách dùng: pilot:report -- [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--exclude slug,slug] [--json]";
    const { values, tokens } = (() => {
        try {
            return parseArgs({ args, tokens: true, options: {
                from: { type: "string" }, to: { type: "string" }, exclude: { type: "string" }, json: { type: "boolean" },
            } });
        } catch { throw new UsageError(usage); }
    })();
    if (tokens.length !== Object.keys(values).length) throw new UsageError("Mỗi tham số chỉ dùng một lần. " + usage);
    const { from, to, json = false } = values;
    for (const [name, date] of Object.entries({ from, to })) {
        if (date !== undefined && (!z.iso.date().safeParse(date).success || date.startsWith("0000")))
            throw new UsageError(`--${name} cần ngày có thật dạng YYYY-MM-DD.`);
    }
    if (from && to && from > to) throw new UsageError("--from phải trước hoặc cùng ngày --to.");
    const exclude = values.exclude?.split(",").map(slug => slug.trim().toLowerCase()) ?? [];
    if (exclude.some(s => s.length < 3 || s.length > 48 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s)))
        throw new UsageError("--exclude cần địa chỉ ngắn hợp lệ, cách nhau bằng dấu phẩy.");
    return { from, to, exclude, json };
}

async function run() {
    const options = parsePilotArgs(process.argv.slice(2));
    // Keep dotenv's startup message out of the report.
    process.env.DOTENV_CONFIG_QUIET = "true";
    const { createV2Sequelize } = await import("./connection.js");
    const db = createV2Sequelize();
    try {
        const report = pilotReport(await readPilot(db, options));
        process.stdout.write((options.json ? JSON.stringify(report, null, 2) : pilotTable(report)) + "\n");
    } finally { await db.close(); }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    run().catch((error: unknown) => {
        process.stderr.write((error instanceof UsageError ? error.message : "Không đọc được báo cáo. Kiểm tra cấu hình và kết nối PostgreSQL V2.") + "\n");
        process.exitCode = 1;
    });
}
