#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { findFiles, fixText, lintFile, RULES } from "./index.js";
const HELP = `skill-linter checks Agent Skills (SKILL.md) and instruction files (AGENTS.md, CLAUDE.md, GEMINI.md,
copilot-instructions.md, .cursorrules, .mdc).

Usage: skill-linter [options] [path ...]     default path: .

  --json            machine readable output
  --fix             remove invisible characters and trailing spaces
  --strict          exit 1 for warnings too
  --quiet           hide info messages
  --ignore RULE     skip a rule, can be repeated
  --rules           list all rules
  -v, --version
  -h, --help
`;
function main() {
    let args;
    try {
        args = parseArgs({
            allowPositionals: true,
            options: {
                json: { type: "boolean" }, fix: { type: "boolean" }, strict: { type: "boolean" }, quiet: { type: "boolean" }, rules: { type: "boolean" },
                ignore: { type: "string", multiple: true }, version: { type: "boolean", short: "v" }, help: { type: "boolean", short: "h" },
            },
        });
    }
    catch (e) {
        console.error(`error: ${e.message}\n\n${HELP}`);
        return 2;
    }
    const o = args.values;
    if (o.help)
        return console.log(HELP), 0;
    if (o.version)
        return console.log(JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version), 0;
    if (o.rules) {
        for (const [id, r] of Object.entries(RULES))
            console.log(`${id.padEnd(20)} ${r.severity.padEnd(8)} ${r.about}`);
        return 0;
    }
    const ignore = new Set(o.ignore ?? []);
    const unknown = [...ignore].filter((r) => !(r in RULES));
    if (unknown.length)
        return console.error(`error: unknown rule ${unknown.join(", ")}`), 2;
    const results = [];
    let fixed = 0;
    try {
        const files = [...new Set((args.positionals.length ? args.positionals : ["."]).flatMap(findFiles))];
        for (const f of files) {
            if (o.fix) {
                const before = readFileSync(f, "utf8");
                const after = fixText(before);
                if (after !== before) {
                    writeFileSync(f, after);
                    fixed++;
                }
            }
            const r = lintFile(f);
            r.problems = r.problems.filter((p) => !ignore.has(p.rule) && !(o.quiet && p.severity === "info"));
            results.push(r);
        }
    }
    catch (e) {
        console.error(`error: ${e.message}`);
        return 2;
    }
    const count = (s) => results.reduce((n, r) => n + r.problems.filter((p) => p.severity === s).length, 0);
    const errors = count("error");
    const warnings = count("warning");
    if (o.json)
        console.log(JSON.stringify({ files: results, errors, warnings }, null, 2));
    else {
        const color = process.stdout.isTTY && !process.env.NO_COLOR;
        const paint = { error: "31", warning: "33", info: "36" };
        for (const r of results) {
            if (!r.problems.length)
                continue;
            console.log(`\n${r.path}`);
            for (const p of r.problems) {
                const sev = p.severity.padEnd(8);
                console.log(`  ${String(p.line).padStart(4)}  ${color ? `\x1b[${paint[p.severity]}m${sev}\x1b[0m` : sev} ${p.message}  (${p.rule})`);
            }
        }
        if (fixed)
            console.log(`\nfixed ${fixed} file(s)`);
        console.log(results.length ? `\n${results.length} file(s) checked: ${errors} error(s), ${warnings} warning(s), ${count("info")} info` : "no skill or instruction files found");
    }
    return errors || (o.strict && warnings) ? 1 : 0;
}
process.exitCode = main();
