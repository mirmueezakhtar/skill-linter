// Reads the small part of YAML that skill files use: key: value, quotes, | and > blocks, lists, one level of nesting.

export type Value = string | string[] | Record<string, string>;

export interface Field {
  value: Value;
  line: number;
}

export interface Frontmatter {
  found: boolean;
  fields: Map<string, Field>;
  bodyLine: number; // first line after the closing ---, starting at 1
  problems: { line: number; message: string }[];
}

function unquote(raw: string, line: number, problems: Frontmatter["problems"]): string {
  const s = raw.trim();
  const q = s[0];
  if (q === '"' || q === "'") {
    const end = s.lastIndexOf(q);
    if (end === 0) {
      problems.push({ line, message: "quote is never closed" });
      return s.slice(1);
    }
    const inner = s.slice(1, end);
    return q === "'" ? inner.replace(/''/g, "'") : inner.replace(/\\n/g, "\n").replace(/\\(["\\])/g, "$1");
  }
  const text = s.replace(/\s+#.*$/, "");
  // "description: Use when: ..." breaks real YAML parsers
  if (/:\s/.test(text) || text.endsWith(":")) problems.push({ line, message: "value contains ': ' and needs quotes" });
  if (/^[@`%&*!|>]/.test(text)) problems.push({ line, message: `value can not start with ${text[0]} without quotes` });
  return text;
}

export function parseFrontmatter(lines: string[]): Frontmatter {
  const out: Frontmatter = { found: false, fields: new Map(), bodyLine: 1, problems: [] };
  if (lines[0]?.replace(/^\uFEFF/, "").trimEnd() !== "---") return out;
  const end = lines.findIndex((l, i) => i > 0 && l.trimEnd() === "---");
  if (end < 0) {
    out.problems.push({ line: 1, message: "the closing --- is missing" });
    return out;
  }
  out.found = true;
  out.bodyLine = end + 2;

  let i = 1;
  while (i < end) {
    const line = lines[i]!;
    const n = i + 1;
    i++;
    if (!line.trim() || line.trimStart().startsWith("#")) continue;
    if (line.includes("\t") && /^\s*\t/.test(line)) {
      out.problems.push({ line: n, message: "YAML does not allow tabs for indentation" });
      continue;
    }
    const m = /^([A-Za-z_][\w.-]*)\s*:(?:\s+(.*)|\s*)$/.exec(line);
    if (!m) {
      out.problems.push({ line: n, message: "expected 'key: value'" });
      continue;
    }
    const key = m[1]!;
    const rest = (m[2] ?? "").trim();
    if (out.fields.has(key)) out.problems.push({ line: n, message: `'${key}' is defined twice` });

    const block: string[] = [];
    while (i < end && (/^\s+\S/.test(lines[i]!) || /^-\s/.test(lines[i]!) || (!lines[i]!.trim() && /^[|>]/.test(rest)))) block.push(lines[i++]!);

    let value: Value;
    if (/^[|>][+-]?\d*$/.test(rest)) {
      const indent = Math.min(...block.filter((b) => b.trim()).map((b) => b.length - b.trimStart().length), 99);
      const rows = block.map((b) => b.slice(indent).trimEnd());
      value = (rest[0] === "|" ? rows.join("\n") : rows.join(" ").replace(/\s+/g, " ")).trim();
    } else if (!rest && block.length && block.every((b) => /^\s*-\s/.test(b))) {
      value = block.map((b) => unquote(b.replace(/^\s*-\s+/, ""), n, out.problems));
    } else if (!rest && block.length) {
      value = {};
      for (const b of block) {
        const kv = /^\s+([\w.-]+)\s*:\s*(.*)$/.exec(b);
        if (kv) value[kv[1]!] = unquote(kv[2]!, n, out.problems);
        else out.problems.push({ line: n, message: `can not read the lines below '${key}'` });
      }
    } else if (/^\[.*\]$/.test(rest)) {
      value = rest.slice(1, -1).split(",").map((s) => unquote(s, n, out.problems)).filter(Boolean);
    } else {
      // a long plain value may continue on indented lines
      value = unquote([rest, ...block.map((b) => b.trim())].join(" "), n, out.problems);
    }
    out.fields.set(key, { value, line: n });
  }
  return out;
}
