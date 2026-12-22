import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { kindOf, lintText } from "./rules.js";
export { estimateTokens, fixText, kindOf, lintText, RULES } from "./rules.js";
export { parseFrontmatter } from "./frontmatter.js";
const SKIP = new Set(["node_modules", ".git", "dist", "build", "vendor", ".venv", "venv", "__pycache__"]);
/** All skill and instruction files below a folder, or the file itself. */
export function findFiles(target) {
    if (!statSync(target).isDirectory())
        return [target];
    const out = [];
    for (const e of readdirSync(target, { withFileTypes: true })) {
        const p = join(target, e.name);
        if (e.isDirectory()) {
            if (!SKIP.has(e.name))
                out.push(...findFiles(p));
        }
        else if (e.isFile() && kindOf(e.name))
            out.push(p);
    }
    return out.sort();
}
export function lintFile(path) {
    const kind = kindOf(path) ?? "instructions";
    return { path, kind, problems: lintText(readFileSync(path, "utf8"), path, kind) };
}
