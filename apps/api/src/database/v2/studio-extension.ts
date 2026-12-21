import { readFileSync, readdirSync } from "node:fs";
import { z } from "zod";
import "../../config/load-env.js";
import { assertMigrationSources, parseApprovedMigrationChecksums } from "./migration-integrity.js";

// A deployment selects exactly one inventory for its runner, HTTP API and workers.
export const studioEnabled = z.enum(["true", "false"]).default("false")
    .parse(process.env.V2_STORE_STUDIO_ENABLED) === "true";

export const withStudioChecksums = (
    baseline: ReadonlyMap<string, string>, revision: number, checkSources: boolean,
): ReadonlyMap<string, string> => {
    if (!studioEnabled) return baseline;
    const root = new URL("../../../../../", import.meta.url);
    const manifest: unknown = JSON.parse(readFileSync(new URL("docs/database-v2/studio-manifest.json", root), "utf8"));
    const source = new URL("apps/api/src/database/v2/studio-migrations/", root);
    const extension = checkSources
        ? assertMigrationSources(manifest, new Map(readdirSync(source)
            .filter((name) => name.endsWith(".ts"))
            .map((name) => [name.slice(0, -3), readFileSync(new URL(name, source), "utf8")])), revision)
        : parseApprovedMigrationChecksums(manifest, revision);
    const checksums = new Map(baseline);
    for (const [name, hash] of extension) {
        if (checksums.has(name)) throw new Error("Duplicate Studio migration name.");
        checksums.set(name, hash);
    }
    return checksums;
};
