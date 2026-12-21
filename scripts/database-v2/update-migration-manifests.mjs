// Recompute sha256-lf checksums in the migration manifests after a migration source changes.
// Usage: node scripts/database-v2/update-migration-manifests.mjs
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1")), "../..");
const manifests = [
    ["docs/database-v2/migration-manifest.json", "apps/api/src/database/v2/migrations"],
    ["docs/database-v2/studio-manifest.json", "apps/api/src/database/v2/studio-migrations"],
];
for (const [manifestPath, dir] of manifests) {
    const file = path.join(root, manifestPath);
    const manifest = JSON.parse(readFileSync(file, "utf8"));
    for (const name of Object.keys(manifest.migrations)) {
        const source = readFileSync(path.join(root, dir, `${name}.ts`), "utf8").replace(/\r\n/g, "\n");
        const checksum = createHash("sha256").update(source).digest("hex");
        if (manifest.migrations[name] !== checksum) console.log(`${name}: ${checksum}`);
        manifest.migrations[name] = checksum;
    }
    writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`);
}
