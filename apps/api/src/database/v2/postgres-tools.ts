import { spawn } from "node:child_process";
import { open } from "node:fs/promises";
import path from "node:path";
import type { DatabaseEnv } from "../../config/database-env.js";

/** Where pg_dump and pg_restore are: on the path, in a folder, or in a container that runs PostgreSQL. */
export type ToolLocation = { folder?: string; container?: string };
type Run = { database: string; args: readonly string[]; settings: DatabaseEnv; where: ToolLocation };

const run = async (tool: "pg_dump" | "pg_restore", file: string, { database, args, settings, where }: Run): Promise<void> => {
    const host = where.container ? "127.0.0.1" : settings.DATABASE_HOST;
    const port = where.container ? 5432 : settings.DATABASE_PORT;
    const toolArgs = [...args, `--host=${host}`, `--port=${port}`, `--username=${settings.DATABASE_USER}`, "--no-password", `--dbname=${database}`];
    const [command, commandArgs] = where.container
        ? ["docker", ["exec", "-i", "-e", "PGPASSWORD", where.container, tool, ...toolArgs]] as const
        : [where.folder ? path.join(where.folder, tool) : tool, toolArgs] as const;
    const dumping = tool === "pg_dump";
    const handle = await open(file, dumping ? "wx" : "r");
    try {
        await new Promise<void>((resolve, reject) => {
            // The password goes through the environment, so it never shows in a list of processes.
            const child = spawn(command, commandArgs, { env: { ...process.env, PGPASSWORD: settings.DATABASE_PASSWORD },
                stdio: [dumping ? "ignore" : handle.fd, dumping ? handle.fd : "ignore", "pipe"], windowsHide: true });
            let problem = "";
            child.stderr!.on("data", (chunk: Buffer) => { problem = (problem + chunk.toString()).slice(-2000); });
            child.on("error", (error) => reject(new Error(`${tool} could not start (${error.message}). Set PG_BIN or PG_TOOLS_CONTAINER.`)));
            child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`${tool} failed: ${problem.trim()}`))));
        });
    } finally {
        await handle.close();
    }
};

export const dumpDatabase = (file: string, snapshot: string, target: Omit<Run, "args">): Promise<void> =>
    run("pg_dump", file, { ...target, args: ["--format=custom", "--no-owner", "--no-privileges", `--snapshot=${snapshot}`] });

export const restoreDatabase = (file: string, target: Omit<Run, "args">): Promise<void> =>
    run("pg_restore", file, { ...target, args: ["--exit-on-error", "--single-transaction", "--no-owner", "--no-privileges"] });
