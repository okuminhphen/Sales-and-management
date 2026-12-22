// Fails when a Markdown file links to a missing file or heading inside the repository.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, normalize, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const listed = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "-z", "*.md"], { cwd: root, encoding: "utf8" });
// Templates and skills come from Spec Kit and contain placeholder links. Archived reports are frozen history.
const ignored = /^(\.claude|\.agents|docs\/archive)\/|^\.specify\/(templates|integrations|workflows)\//;
const files = listed.split("\0").filter((file) => file && !ignored.test(file) && existsSync(join(root, file)));

const withoutCode = (text) => text.replace(/^( *)(```|~~~)[\s\S]*?^\1\2 *$/gm, "");
const slug = (heading) => heading.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").trim().toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, "").replace(/\s/g, "-");

const headings = new Map();
const anchorsOf = (path) => {
    if (!headings.has(path)) {
        const text = withoutCode(readFileSync(path, "utf8").replace(/\r\n/g, "\n"));
        const seen = new Map();
        const anchors = new Set([...text.matchAll(/<a (?:id|name)="([^"]+)"/g)].map((match) => match[1]));
        for (const [, title] of text.matchAll(/^#{1,6} +(.+?) *#*$/gm)) {
            const base = slug(title);
            const repeat = seen.get(base) ?? 0;
            seen.set(base, repeat + 1);
            anchors.add(repeat ? `${base}-${repeat}` : base);
        }
        headings.set(path, anchors);
    }
    return headings.get(path);
};

const problems = [];
let checked = 0;
for (const file of files) {
    const text = withoutCode(readFileSync(join(root, file), "utf8").replace(/\r\n/g, "\n")).replace(/`[^`\n]*`/g, "");
    for (const [, target] of text.matchAll(/\]\(<?([^)\s>]+)>?(?: +"[^"]*")?\)/g)) {
        if (/^[a-z][a-z+.-]*:/i.test(target)) continue;
        checked += 1;
        const [path, anchor] = target.split("#").map(decodeURIComponent);
        const full = path ? normalize(join(root, path.startsWith("/") ? "" : dirname(file), path)) : join(root, file);
        if (relative(root, full).startsWith("..") || !existsSync(full)) problems.push(`${file}: missing file ${target}`);
        else if (anchor && full.endsWith(".md") && statSync(full).isFile() && !anchorsOf(full).has(anchor)) {
            problems.push(`${file}: missing heading ${target}`);
        }
    }
}

for (const problem of problems) console.error(problem);
console.log(`${files.length} Markdown files, ${checked} internal links, ${problems.length} broken`);
process.exitCode = problems.length ? 1 : 0;
