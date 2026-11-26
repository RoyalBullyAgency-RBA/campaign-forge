// Writes the baseline as the check wants it: per file and rule what ESLint finds, no more than the default branch
// allows, at today's paths. It never raises a count above what the default branch allows, and it lowers counts only
// through ESLint's --prune-suppressions, which rewrites a copy of what is allowed.
// Usage: bun run strict:prune
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  allowedCounts,
  baselinePath,
  compareWithDefaultBranch,
  equal,
  formatBaseline,
  mergeFirst,
  parseBaseline,
  readBaseline,
  step,
} from "./baseline.ts";
import { eslint, found } from "./eslint.ts";
import { readIfPresent, root, writeDenoTypes } from "./process.ts";

if (process.argv.length > 2) {
  console.error("bun run strict:prune takes no arguments: it always prunes the whole baseline");
  process.exit(2);
}

const baseline = readBaseline();
const comparison = await compareWithDefaultBranch();
await writeDenoTypes();
const directory = mkdtempSync(join(tmpdir(), "strict-"));
try {
  const copy = join(directory, "baseline.json");
  writeFileSync(copy, formatBaseline(allowedCounts(comparison, baseline)));
  const results = await eslint(copy, { prune: true });
  const unreadable = results.filter((result) => result.unreadable).map(({ file }) => file);
  if (unreadable.length > 0) throw new Error(`ESLint could not read ${unreadable.join(", ")}`);
  const { pruned, raised } = step(comparison, baseline, found(results));
  // The default branch lowered what this branch has not merged.
  if (raised.length > 0 && comparison.behind) throw new Error(mergeFirst);
  // ESLint keeps the entries of files it no longer finds.
  const linted = new Set(results.map(({ file }) => file));
  const rewritten = parseBaseline(readIfPresent(copy) ?? "", "ESLint's pruned baseline");
  const written = new Map([...rewritten].filter(([file]) => linted.has(file)));
  if (!equal(written, pruned)) {
    throw new Error(`ESLint's --prune-suppressions wrote other counts than the check expects:
${formatBaseline(written)}`);
  }
  writeFileSync(join(root, baselinePath), formatBaseline(written));
} finally {
  rmSync(directory, { recursive: true });
}
