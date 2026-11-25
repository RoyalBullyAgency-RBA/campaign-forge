// Moves the baseline entries of renamed files and lowers what has been fixed. It never raises a count.
// Usage: pnpm strict:prune
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  baselinePath,
  compareWithDefaultBranch,
  formatBaseline,
  isPresent,
  mergeFirst,
  raisedCounts,
  readBaseline,
  type Counts,
} from "./baseline.ts";
import { eslint } from "./eslint.ts";
import { readIfPresent, root, writeDenoTypes } from "./process.ts";

if (process.argv.length > 2) throw new Error("pnpm strict:prune takes no arguments");

const baseline = readBaseline();
const { limits, behind, renamed } = await compareWithDefaultBranch();

const entries: Counts = new Map(baseline);
for (const [file, rules] of baseline) {
  const target = isPresent(file) ? undefined : renamed(file);
  if (target === undefined || entries.has(target)) continue;
  const moved = new Map(rules);
  const raised = raisedCounts(new Map([[target, rules]]), limits);
  if (raised.length > 0 && behind) throw new Error(mergeFirst);
  for (const { rule } of raised) moved.delete(rule);
  entries.delete(file);
  if (moved.size > 0) entries.set(target, moved);
  console.log(`${file} is now ${target}`);
}

await writeDenoTypes();
const directory = mkdtempSync(join(tmpdir(), "strict-"));
try {
  const copy = join(directory, "baseline.json");
  writeFileSync(copy, formatBaseline(entries));
  const results = await eslint(copy, { prune: true });
  const unreadable = results.filter((result) => result.unreadable).map(({ file }) => file);
  if (unreadable.length > 0) throw new Error(`ESLint could not read ${unreadable.join(", ")}`);
  const pruned = JSON.parse(readIfPresent(copy) ?? "") as Record<string, unknown>;
  const linted = new Set(results.map(({ file }) => file));
  const kept = Object.entries(pruned).filter(([file]) => linted.has(file));
  writeFileSync(join(root, baselinePath), `${JSON.stringify(Object.fromEntries(kept), null, 2)}\n`);
} finally {
  rmSync(directory, { recursive: true });
}
