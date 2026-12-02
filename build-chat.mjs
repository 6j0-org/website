// Checks chat.yaml and writes it to dist/chat.json for the page. Run by `npm run build`.
// Exits non-zero with a message naming the problem, so a bad edit fails the build.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { parseDocument } from "yaml";

const SRC = "chat.yaml";
const OUT = "dist/chat.json";

const text = readFileSync(SRC, "utf8");
const doc = parseDocument(text, { prettyErrors: true });
if (doc.errors.length) {
  for (const e of doc.errors) console.error(`${SRC}: ${e.message}`);
  process.exit(1);
}
const data = doc.toJS();

const problems = [];
const fail = (where, msg) => problems.push(`${SRC}: ${where}: ${msg}`);

// A line or a list of lines, all non-empty strings (numbers are allowed and become strings).
function lines(value, where) {
  const list = Array.isArray(value) ? value : [value];
  if (!list.length) fail(where, "needs at least one line");
  return list.map((v, i) => {
    if (typeof v === "number") v = String(v);
    if (typeof v !== "string" || !v.trim()) {
      fail(Array.isArray(value) ? `${where}[${i + 1}]` : where, "must be non-empty text");
      return "";
    }
    v = v.trim();
    // Every "](" must be part of a [text](url) link the page can turn into one.
    const bare = v.replace(/\[[^\]]+\]\((?:https?:\/\/|mailto:)[^\s)]+\)/g, "");
    if (bare.includes("](")) {
      fail(Array.isArray(value) ? `${where}[${i + 1}]` : where,
        "has a link that won't work; write [text](https://...), [text](http://...), or [text](mailto:...)");
    }
    return v;
  });
}

if (!data || typeof data !== "object") {
  fail("top level", "expected `topics:` and `fallback:`");
} else {
  if (!Array.isArray(data.topics) || !data.topics.length) fail("topics", "must be a list with at least one topic");
  if (data.fallback === undefined) fail("fallback", "is missing");
}

const topics = (Array.isArray(data?.topics) ? data.topics : []).map((t, i) => {
  const where = `topic ${i + 1}`;
  if (!t || typeof t !== "object") {
    fail(where, "must have `match` and `answer`");
    return null;
  }
  for (const key of Object.keys(t)) {
    if (key !== "match" && key !== "answer") fail(where, `unknown key \`${key}\` (expected match and answer)`);
  }
  if (!Array.isArray(t.match) || !t.match.length) fail(where, "`match` must be a list of patterns");
  const match = (Array.isArray(t.match) ? t.match : []).map((p, j) => {
    const pw = `${where}, pattern ${j + 1}`;
    if (!Array.isArray(p) || !p.length) {
      fail(pw, "must be a list of words in [brackets], e.g. [what, this|site]");
      return [];
    }
    return p.map((w) => {
      const word = String(w).toLowerCase().trim();
      if (!/^[a-z0-9]+(\|[a-z0-9]+)*$/.test(word)) {
        fail(pw, `"${w}" should be lowercase letters and digits, with | between alternatives`);
      }
      return word;
    });
  });
  if (t.answer === undefined) fail(where, "is missing `answer`");
  return { match, answer: lines(t.answer ?? [], `${where}, answer`) };
});

const fallback = lines(data?.fallback ?? [], "fallback");

if (problems.length) {
  for (const p of problems) console.error(p);
  process.exit(1);
}

mkdirSync("dist", { recursive: true });
writeFileSync(OUT, JSON.stringify({ topics, fallback }));
console.log(`${OUT}: ${topics.length} topics, ${fallback.length} fallback lines`);
