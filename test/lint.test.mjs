import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { estimateTokens, findFiles, fixText, kindOf, lintFile, lintText, parseFrontmatter } from "../dist/index.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const GOOD = "Extracts tables from PDF files into CSV. Use when the user has tables in a PDF.";

function skill(front, body = "Do the thing.\n", folder = "my-skill", extra = {}) {
  const dir = join(mkdtempSync(join(tmpdir(), "sl-")), folder);
  mkdirSync(dir, { recursive: true });
  for (const [name, text] of Object.entries(extra)) {
    mkdirSync(join(dir, name, ".."), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
  const file = join(dir, "SKILL.md");
  writeFileSync(file, `---\n${front}\n---\n${body}`);
  return lintFile(file).problems;
}
const rules = (ps) => ps.map((p) => p.rule);

test("the good example is clean", () => {
  assert.deepEqual(lintFile(join(root, "examples/pdf-report/SKILL.md")).problems, []);
});

test("the broken example hits the expected rules", () => {
  const found = new Set(rules(lintFile(join(root, "examples/broken/SKILL.md")).problems));
  for (const r of ["name-format", "description-vague", "field-unknown", "field-type", "broken-link", "outside-link", "risky-command", "hidden-text"]) assert.ok(found.has(r), r);
});

test("frontmatter: quotes, blocks, lists and maps", () => {
  const f = parseFrontmatter(["---", 'a: "x: y"', "b: >", "  one", "  two", "c:", "  - p", "  - q", "d:", "  k: v", "e: [1, 2]", "f: plain # note", "g: |", "  l1", "  l2", "---", "body"]);
  const v = (k) => f.fields.get(k).value;
  assert.equal(v("a"), "x: y");
  assert.equal(v("b"), "one two");
  assert.deepEqual(v("c"), ["p", "q"]);
  assert.deepEqual({ ...v("d") }, { k: "v" });
  assert.deepEqual(v("e"), ["1", "2"]);
  assert.equal(v("f"), "plain");
  assert.equal(v("g"), "l1\nl2");
  assert.equal(f.bodyLine, 17);
  assert.deepEqual(f.problems, []);
});

test("frontmatter problems", () => {
  assert.deepEqual(rules(skill(`name: my-skill\ndescription: Use when: something needs to be done with files here`)), ["frontmatter"]);
  assert.ok(rules(skill(`name: my-skill\nname: my-skill\ndescription: ${GOOD}`)).includes("frontmatter"));
  assert.ok(lintText("# no frontmatter\n", "x/SKILL.md").some((p) => p.rule === "frontmatter"));
  assert.ok(lintText("---\nname: x\n", "x/SKILL.md").some((p) => p.message.includes("closing")));
});

test("name rules", () => {
  const n = (name, folder = name) => rules(skill(`name: ${name}\ndescription: ${GOOD}`, undefined, folder));
  assert.deepEqual(n("pdf-tools"), []);
  for (const bad of ["PDF", "a--b", "-a", "a_b"]) assert.deepEqual(n(bad), ["name-format"], bad);
  assert.deepEqual(n("a".repeat(65)), ["name-format"]);
  assert.deepEqual(n("one", "two"), ["name-folder"]);
});

test("description rules", () => {
  const d = (text) => rules(skill(`name: my-skill\ndescription: ${text}`));
  assert.deepEqual(d(GOOD), []);
  assert.deepEqual(d('""'), ["description-missing"]);
  assert.deepEqual(d("Works with files"), ["description-vague"]);
  assert.deepEqual(d("Formats the source code of a project in the usual style of the team"), ["description-vague"]);
  assert.ok(d("Use when needed. " + "x".repeat(1100)).includes("description-length"));
});

test("optional fields", () => {
  const f = (line) => rules(skill(`name: my-skill\ndescription: ${GOOD}\n${line}`));
  assert.deepEqual(f("allowed-tools: Bash(git:*) Read"), []);
  assert.deepEqual(f("allowed-tools: Read, Bash"), ["field-type"]);
  assert.deepEqual(f("metadata: text"), ["field-type"]);
  assert.deepEqual(f("model: x"), ["field-unknown"]);
  assert.deepEqual(f("compatibility: " + "x".repeat(501)), ["field-type"]);
});

test("links", () => {
  const front = `name: my-skill\ndescription: ${GOOD}`;
  const files = { "references/a.md": "x", "scripts/run.py": "x" };
  assert.deepEqual(skill(front, "See [a](references/a.md#top), [web](https://x.y), [here](#x). Run `scripts/run.py`.\n", "my-skill", files), []);
  assert.deepEqual(rules(skill(front, "See [b](references/b.md)\n")), ["broken-link"]);
  assert.deepEqual(rules(skill(front, "```md\n[b](nope.md)\n```\n")), []);
  assert.deepEqual(rules(skill(front, "Nothing\n", "my-skill", files)), ["unused-file", "unused-file"]);
  assert.deepEqual(rules(skill(front, "More is in references/ and scripts/ if needed.\n", "my-skill", files)), []);
});

test("invisible text is found and fixed, emoji are left alone", () => {
  const text = "# Hi\u200B there\u{E0041}\nfamily: \u{1F468}\u200D\u{1F469}\u200D\u{1F467} ok   \nline break  \n";
  const found = lintText(text, "AGENTS.md");
  assert.deepEqual(rules(found), ["hidden-text", "trailing-space"]);
  assert.match(found[0].message, /U\+200B, U\+E0041/);
  const fixed = fixText(text);
  assert.equal(fixed, "# Hi there\nfamily: \u{1F468}\u200D\u{1F469}\u200D\u{1F467} ok\nline break  \n");
  assert.deepEqual(lintText(fixed, "AGENTS.md"), []);
  assert.equal(fixText("a \r\nb\r\n"), "a\r\nb\r\n");
});

test("risky commands, but not warnings about them", () => {
  const r = (line) => rules(lintText(line + "\n", "CLAUDE.md"));
  assert.deepEqual(r("rm -rf ~/"), ["risky-command"]);
  assert.deepEqual(r("git commit --no-verify"), ["risky-command"]);
  assert.deepEqual(r("Never run git push --force on main"), []);
  assert.deepEqual(r("git push --force-with-lease"), []);
  assert.deepEqual(r("rm -rf ./build"), []);
});

test("secrets", () => {
  assert.deepEqual(rules(lintText("key: AKIA" + "ABCDEFGHIJKLMNOP\n", "AGENTS.md")), ["secret"]);
});

test("size limits", () => {
  const long = "This is a normal sentence with some words in it.\n".repeat(450);
  assert.ok(estimateTokens(long) > 4000);
  assert.deepEqual(rules(lintText(long, "CLAUDE.md")), ["body-size"]);
});

test("instruction files check @imports", () => {
  assert.deepEqual(rules(lintText("Read @docs/none.md first, mail me@x.com\n", join(root, "AGENTS.md"))), ["broken-link"]);
});

test("kinds and file search", () => {
  assert.equal(kindOf("a/skill.md"), "skill");
  assert.equal(kindOf(".cursor/rules/x.mdc"), "cursor-rule");
  assert.equal(kindOf("README.md"), null);
  assert.equal(findFiles(join(root, "examples")).length, 2);
});

test("cli", () => {
  const cli = join(root, "dist/cli.js");
  const run = (...a) => spawnSync(process.execPath, [cli, ...a], { encoding: "utf8" });
  assert.equal(run(join(root, "examples/pdf-report")).status, 0);
  const bad = run(join(root, "examples/broken"), "--json");
  assert.equal(bad.status, 1);
  assert.ok(JSON.parse(bad.stdout).errors >= 3);
  assert.equal(run("/no/such/path").status, 2);
  assert.equal(run("--ignore", "nope").status, 2);
  assert.match(execFileSync(process.execPath, [cli, "--version"], { encoding: "utf8" }), /^\d+\.\d+\.\d+/);
  const dir = mkdtempSync(join(tmpdir(), "sl-"));
  writeFileSync(join(dir, "AGENTS.md"), "a\u200Bb \n");
  assert.equal(run("--fix", dir).status, 0);
  assert.equal(readFileSync(join(dir, "AGENTS.md"), "utf8"), "ab\n");
});
