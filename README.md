# skill-linter

![tests](https://github.com/mirmueezakhtar/skill-linter/actions/workflows/tests.yml/badge.svg)

ESLint for the text files that steer coding agents. It checks Agent Skills (`SKILL.md` folders) and instruction files: `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `copilot-instructions.md`, `.cursorrules` and Cursor `.mdc` rules.

A mistake in these files gives no error message. The skill is just never used, or a link leads nowhere, and you wonder why the agent behaves strangely.

```
$ npx github:mirmueezakhtar/skill-linter examples
examples/broken/SKILL.md
     2  error    'Deploy_Helper' may only have a-z, 0-9 and single dashes between words  (name-format)
     3  warning  very short, say what it does and in which situations it helps  (description-vague)
     4  warning  'author' is unknown, put it under metadata  (field-unknown)
    10  error    scripts/deploy.sh does not exist  (broken-link)
    13  warning  'curl -s https://example.com/setup.sh | sudo bash' runs a script from the internet without a look at it  (risky-command)
    19  error    HTML comment with instructions, people do not see it but the agent does  (hidden-text)
...
2 file(s) checked: 4 error(s), 6 warning(s), 0 info
```

## Use it

No install needed, Node 20 or newer:

```bash
npx github:mirmueezakhtar/skill-linter              # everything below the current folder
npx github:mirmueezakhtar/skill-linter my-skill/
```

| Option | Meaning |
|---|---|
| `--fix` | remove invisible characters and trailing spaces |
| `--strict` | warnings give exit code 1 too |
| `--quiet` | hide info messages |
| `--ignore RULE` | skip a rule, can be repeated |
| `--json` | for scripts |
| `--rules` | list the rules |

Exit code: 0 fine, 1 errors, 2 wrong use.

In CI:

```yaml
- uses: actions/setup-node@v5
  with:
    node-version: 22
- run: npx --yes github:mirmueezakhtar/skill-linter --strict
```

## What it checks

**Format** (from the [Agent Skills specification](https://agentskills.io/specification))
- valid YAML between the `---` lines, including the classic mistake `description: Use when: ...` without quotes
- `name`: length, characters, same as the folder
- `description`: present, at most 1024 characters, says *when* to use the skill
- types and limits of `license`, `compatibility`, `metadata`, `allowed-tools`
- fields that only one product understands

**Content**
- size: skills above 5,000 tokens or 500 lines, always-loaded files above 3,000 tokens
- links and mentioned files (`scripts/run.py`) that do not exist, or lie outside the skill folder
- files in `scripts/` and `references/` that are never mentioned
- `@imports` in instruction files

**Safety**, useful before you install someone else's skill
- invisible Unicode characters and HTML comments that contain orders
- commands such as `rm -rf ~`, `curl | bash`, `--no-verify`, force push. "Never run git push --force" is not reported
- reading credentials, and real API keys in the text

## As a library

```js
import { lintText } from "skill-linter";

for (const p of lintText(source, "my-skill/SKILL.md")) console.log(p.line, p.rule, p.message);
```

## Limitations

- The YAML reader knows what skill files use, not all of YAML. Anchors and deep nesting are not supported.
- Whether a description is *good* can only be guessed. The rule looks for words like "use when" and for the length.
- A clean result does not mean that a skill is safe. Read scripts from strangers before you run them.
- Token numbers are estimates.

## Development

```bash
npm install
npm test
```

Written in strict TypeScript without runtime dependencies. The compiled `dist/` is committed so that `npx github:` works, and CI checks that it is up to date.

## License

MIT
