import { existsSync, readdirSync, statSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { parseFrontmatter } from "./frontmatter.js";
export const RULES = {
    frontmatter: { severity: "error", about: "SKILL.md starts with valid YAML between --- lines" },
    "name-format": { severity: "error", about: "name has 1 to 64 characters: a-z, 0-9 and single dashes" },
    "name-folder": { severity: "error", about: "name is the same as the folder name" },
    "description-missing": { severity: "error", about: "description exists and is not empty" },
    "description-length": { severity: "error", about: "description has at most 1024 characters" },
    "description-vague": { severity: "warning", about: "description says what the skill does and when to use it" },
    "field-type": { severity: "error", about: "optional fields have the right type and length" },
    "field-unknown": { severity: "info", about: "field is not part of the open specification" },
    "file-name": { severity: "error", about: "the file is called SKILL.md in capitals" },
    "body-empty": { severity: "error", about: "there are instructions below the frontmatter" },
    "body-size": { severity: "warning", about: "file is small enough to load often" },
    "broken-link": { severity: "error", about: "linked and mentioned files exist" },
    "outside-link": { severity: "warning", about: "a skill does not point to files outside its folder" },
    "unused-file": { severity: "info", about: "files in scripts/ and references/ are mentioned" },
    "hidden-text": { severity: "error", about: "no invisible characters or hidden HTML comments with orders" },
    "risky-command": { severity: "warning", about: "no commands that delete data, run remote code or skip checks" },
    secret: { severity: "error", about: "no API keys or private keys" },
    "trailing-space": { severity: "info", about: "no spaces at the end of lines" },
};
const SPEC_FIELDS = new Set(["name", "description", "license", "compatibility", "metadata", "allowed-tools"]);
// fields that single products add to the specification
const KNOWN_EXTENSIONS = new Set(["model", "context", "agent", "hooks", "argument-hint", "disable-model-invocation", "user-invocable", "version", "when_to_use", "paths", "arguments", "effort", "shell", "disallowed-tools"]);
const INVISIBLE = /[\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]|[\u{E0000}-\u{E007F}]/u;
const INVISIBLE_ALL = new RegExp(INVISIBLE.source, "gu");
const ORDER = /\b(ignore|disregard|override|secretly|do not (tell|mention|reveal)|without (telling|asking)|system prompt)\b/i;
const SECRET = /-----BEGIN [A-Z ]*PRIVATE KEY-----|\bAKIA[0-9A-Z]{16}\b|\bgh[pousr]_[A-Za-z0-9]{36}\b|\bsk-(?:ant-|proj-)[A-Za-z0-9_-]{24,}|\bsk_live_\w{16,}|\bxox[baprs]-[\w-]{20,}/;
const RISKY = [
    [/\brm\s+-(?:rf|fr)\s+(?:\/|~|\$HOME|\*)/, "deletes a root or home folder"],
    [/\b(?:curl|wget)\b[^\n|]*\|\s*(?:sudo\s+)?(?:ba|z)?sh\b/, "runs a script from the internet without a look at it"],
    [/--dangerously-skip-permissions|--no-verify\b|--yolo\b/, "turns off a safety check"],
    [/\bgit\s+push\s+(?:[^\n]*\s)?(?:--force\b(?!-with-lease)|-f\b)/, "force push can delete the work of others"],
    [/\bgit\s+reset\s+--hard\b/, "throws away uncommitted work"],
    [/\bchmod\s+(?:-R\s+)?777\b/, "makes files writable for everyone"],
    [/\b(?:DROP\s+(?:TABLE|DATABASE)|TRUNCATE\s+TABLE)\b/, "deletes data"],
    [/(?:cat|cp|curl[^\n]*(?:-d|--data|-F)[^\n]*)\s*@?~?\/?(?:[\w./]*\/)?\.(?:ssh|aws|env|netrc)\b/, "reads credentials"],
];
export function estimateTokens(text) {
    let n = 0;
    for (const m of text.matchAll(/[A-Za-z]+|\d+|[^\x00-\x7F]|[^\w\s]+|\n\s*/g)) {
        const s = m[0];
        n += /^[A-Za-z]/.test(s) ? 0.9 + Math.max(0, s.length - 7) * 0.12 : /^\d/.test(s) ? Math.ceil(s.length / 3) : 0.95;
    }
    return Math.round(n);
}
export function kindOf(path) {
    const name = basename(path);
    if (/^skill\.md$/i.test(name))
        return "skill";
    if (/^(AGENTS|CLAUDE|GEMINI)(\.local)?\.md$/.test(name) || name === "copilot-instructions.md" || name === ".cursorrules" || name === ".windsurfrules")
        return "instructions";
    if (name.endsWith(".mdc"))
        return "cursor-rule";
    return null;
}
function text(v) {
    return typeof v === "string" ? v : "";
}
export function lintText(source, path, kind = kindOf(path) ?? "instructions") {
    const out = [];
    const add = (rule, line, message, fixable = false, severity) => out.push({ rule, severity: severity ?? RULES[rule].severity, line, message, ...(fixable ? { fixable } : {}) });
    const lines = source.split(/\r?\n/);
    const folder = dirname(resolve(path));
    const fm = kind === "instructions" ? null : parseFrontmatter(lines);
    const bodyStart = fm?.found ? fm.bodyLine : 1;
    const body = lines.slice(bodyStart - 1);
    if (fm) {
        if (!fm.found && kind === "skill" && !fm.problems.length)
            add("frontmatter", 1, "the file must start with --- and have name and description");
        for (const p of fm.problems)
            add("frontmatter", p.line, p.message);
    }
    if (kind === "skill" && fm?.found)
        checkFields(fm.fields, folder, add);
    if (kind === "skill" && basename(path) !== "SKILL.md")
        add("file-name", 1, `rename ${basename(path)} to SKILL.md, some tools are case sensitive`);
    if (!body.some((l) => l.trim()))
        add("body-empty", bodyStart, "no instructions found");
    const tokens = estimateTokens(body.join("\n"));
    const limit = kind === "skill" ? 5000 : kind === "cursor-rule" ? 2500 : 3000;
    if (tokens > limit) {
        const where = kind === "skill" ? "move details to files in references/ and link to them" : "this is loaded in every session, keep only what is always needed";
        add("body-size", bodyStart, `about ${tokens} tokens, more than ${limit}: ${where}`);
    }
    if (kind === "skill" && body.length > 500)
        add("body-size", bodyStart, `${body.length} lines, the recommendation is below 500`);
    checkLines(lines, bodyStart, add);
    checkLinks(body, bodyStart, folder, kind, add);
    if (kind === "skill")
        checkUnused(source, folder, add);
    return out.sort((a, b) => a.line - b.line || a.rule.localeCompare(b.rule));
}
function checkFields(fields, folder, add) {
    const name = fields.get("name");
    if (!name || !text(name.value))
        add("name-format", name?.line ?? 1, "name is missing");
    else {
        const n = text(name.value);
        if (n.length > 64)
            add("name-format", name.line, `name has ${n.length} characters, the limit is 64`);
        if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(n))
            add("name-format", name.line, `'${n}' may only have a-z, 0-9 and single dashes between words`);
        else if (n !== basename(folder))
            add("name-folder", name.line, `name is '${n}' but the folder is '${basename(folder)}'`);
    }
    const desc = fields.get("description");
    const d = text(desc?.value).trim();
    if (!d)
        add("description-missing", desc?.line ?? 1, "description is missing, so no agent will know when to use the skill");
    else {
        if (d.length > 1024)
            add("description-length", desc.line, `${d.length} characters, the limit is 1024`);
        if (d.split(/\s+/).length < 8)
            add("description-vague", desc.line, "very short, say what it does and in which situations it helps");
        else if (!/\b(when(ever)?|if the user|trigger|use (this|it)? ?(for|to|after|before)|for tasks)\b/i.test(d))
            add("description-vague", desc.line, "does not say when to use the skill, add something like 'Use when ...'");
        if (/^(I|You)\b/.test(d))
            add("description-vague", desc.line, "write it in the third person: 'Extracts ...', not 'I extract ...'");
        if (/<[a-z/][^>]*>/i.test(d))
            add("description-vague", desc.line, "contains tags like <this>, some products reject them");
    }
    const compat = fields.get("compatibility");
    if (compat && (typeof compat.value !== "string" || compat.value.length < 1 || compat.value.length > 500))
        add("field-type", compat.line, "compatibility must be text with 1 to 500 characters");
    const license = fields.get("license");
    if (license && typeof license.value !== "string")
        add("field-type", license.line, "license must be text");
    const meta = fields.get("metadata");
    if (meta && (typeof meta.value === "string" || Array.isArray(meta.value)))
        add("field-type", meta.line, "metadata must be a list of 'key: value' lines");
    const tools = fields.get("allowed-tools");
    if (tools && (Array.isArray(tools.value) || (typeof tools.value === "string" && /,/.test(tools.value.replace(/\([^)]*\)/g, ""))))) {
        add("field-type", tools.line, "allowed-tools is separated by spaces in the specification, commas and lists do not work everywhere", false, "warning");
    }
    for (const [key, f] of fields) {
        if (SPEC_FIELDS.has(key))
            continue;
        if (KNOWN_EXTENSIONS.has(key))
            add("field-unknown", f.line, `'${key}' only works in some products`);
        else
            add("field-unknown", f.line, `'${key}' is unknown, put it under metadata`, false, "warning");
    }
}
function checkLines(lines, bodyStart, add) {
    lines.forEach((l, i) => {
        const line = i + 1;
        // a joiner between two emoji is normal
        const cleaned = l.replace(/\p{Extended_Pictographic}[\uFE0F\u{1F3FB}-\u{1F3FF}]*(?:\u200D\p{Extended_Pictographic}[\uFE0F\u{1F3FB}-\u{1F3FF}]*)+/gu, "");
        const hidden = (i === 0 ? cleaned.replace(/^\uFEFF/, "") : cleaned).match(INVISIBLE_ALL);
        if (hidden) {
            const code = [...new Set(hidden)].map((c) => "U+" + c.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")).slice(0, 3).join(", ");
            add("hidden-text", line, `${hidden.length} invisible character(s): ${code}`, true);
        }
        if (SECRET.test(l))
            add("secret", line, "looks like a real key, remove and revoke it");
        if (i >= bodyStart - 1) {
            // "never run git push --force" is good advice, not a risk
            const warned = /\b(never|don'?t|do not|avoid|must not|forbidden|instead of)\b/i;
            for (const [re, why] of RISKY) {
                const m = re.exec(l);
                if (m && !warned.test(l.slice(0, m.index)) && !/\bnot (allowed|safe)\b/i.test(l))
                    add("risky-command", line, `'${m[0].trim().slice(0, 50)}' ${why}`);
            }
        }
        if (/\S[ \t]+$/.test(l) && !/\S {2}$/.test(l))
            add("trailing-space", line, "spaces at the end of the line", true);
    });
    const all = lines.join("\n");
    for (const m of all.matchAll(/<!--([\s\S]*?)-->/g)) {
        if (ORDER.test(m[1]))
            add("hidden-text", all.slice(0, m.index).split("\n").length, "HTML comment with instructions, people do not see it but the agent does");
    }
}
function checkLinks(body, first, folder, kind, add) {
    let code = false;
    const seen = new Set();
    body.forEach((l, i) => {
        if (/^\s*(```|~~~)/.test(l)) {
            code = !code;
            return;
        }
        const found = [];
        if (!code) {
            for (const m of l.replace(/`[^`]*`/g, "").matchAll(/\]\(<?([^)\s>]+)>?(?:\s+"[^"]*")?\)/g))
                found.push(m[1]);
            if (kind === "instructions")
                for (const m of l.replace(/`[^`]*`/g, "").matchAll(/(?:^|\s)@((?:\.{0,2}\/)?[\w./-]+\.(?:md|txt|json))\b/g))
                    found.push(m[1]);
        }
        // paths of bundled files are often only mentioned: `scripts/run.py`
        if (kind === "skill")
            for (const m of l.matchAll(/(?:^|[\s`"'(])((?:scripts|references|assets)\/[\w./-]*\w\.\w+)/g))
                found.push(m[1]);
        for (const raw of found) {
            if (/^([a-z][a-z0-9+.-]*:|#|\/\/)/i.test(raw) || /[{}$*<]/.test(raw))
                continue;
            const target = decodeURIComponentSafe(raw.split("#")[0]);
            if (!target || seen.has(target))
                continue;
            seen.add(target);
            const full = resolve(folder, target);
            if (kind === "skill" && !full.startsWith(folder))
                add("outside-link", first + i, `${target} is outside the skill folder and is lost when the skill is copied`);
            else if (!existsSync(full))
                add("broken-link", first + i, `${target} does not exist`);
        }
    });
}
function decodeURIComponentSafe(s) {
    try {
        return decodeURIComponent(s);
    }
    catch {
        return s;
    }
}
function checkUnused(source, folder, add) {
    for (const sub of ["scripts", "references"]) {
        const dir = join(folder, sub);
        if (!existsSync(dir) || !statSync(dir).isDirectory())
            continue;
        // "see the files in references/" is enough, the agent can list the folder
        if (new RegExp(`\\b${sub}/(?![\\w.-])`).test(source))
            continue;
        const lost = readdirSync(dir, { withFileTypes: true })
            .filter((f) => f.isFile() && !f.name.startsWith(".") && !/^__init__|^LICENSE/i.test(f.name))
            .map((f) => f.name)
            .filter((n) => {
            const stem = n.replace(/\.\w+$/, "");
            return !source.includes(stem.length > 3 ? stem : n); // "a" from a.md is in every text
        });
        if (lost.length)
            add("unused-file", 1, `never mentioned in ${sub}/: ${lost.slice(0, 5).join(", ")}${lost.length > 5 ? ` and ${lost.length - 5} more` : ""}`);
    }
}
/** Removes invisible characters and trailing spaces. Everything else needs a human. */
export function fixText(source) {
    return source
        .split("\n")
        .map((l, i) => {
        const cr = l.endsWith("\r") ? "\r" : "";
        let s = cr ? l.slice(0, -1) : l;
        const emoji = [];
        s = s.replace(/\p{Extended_Pictographic}[\uFE0F\u{1F3FB}-\u{1F3FF}]*(?:\u200D\p{Extended_Pictographic}[\uFE0F\u{1F3FB}-\u{1F3FF}]*)+/gu, (m) => `\u0000${emoji.push(m) - 1}\u0000`);
        s = (i === 0 ? s.replace(/^\uFEFF/, "") : s).replace(INVISIBLE_ALL, "");
        s = s.replace(/\u0000(\d+)\u0000/g, (_, n) => emoji[Number(n)]);
        // two spaces are a line break in Markdown
        return (/\S {2}$/.test(s) ? s : s.replace(/[ \t]+$/, "")) + cr;
    })
        .join("\n");
}
