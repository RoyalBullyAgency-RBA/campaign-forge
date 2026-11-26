// Moves the baseline entries of renamed files and lowers what has been fixed. It never raises a count above what the
// default branch allows.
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
  move,
  raisedCounts,
  readBaseline,
} from "./baseline.ts";
import { eslint } from "./eslint.ts";
import { readIfPresent, root, writeDenoTypes } from "./process.ts";

if (process.argv.length > 2) {
  console.error("pnpm strict:prune takes no arguments: it always prunes the whole baseline");
  process.exit(2);
}

const baseline = readBaseline();
const { limits, behind, renamed } = await compareWithDefaultBranch();

// An entry at a path still in use, within what it may have, is that of the file now there.
const raisedFiles = new Set(raisedCounts(baseline, limits).map(({ file }) => file));
const queue = [...baseline.keys()].filter((file) => !isPresent(file) || raisedFiles.has(file));
const moves = new Map<string, string>();
for (const file of queue) {
  const target = renamed.get(file);
  if (target === undefined || moves.has(file)) continue;
  moves.set(file, target);
  // The entry in the way moves on too.
  if (baseline.has(target)) queue.push(target);
}
for (const [file, target] of moves) if (baseline.has(target) && !moves.has(target)) moves.delete(file);
for (const [file, target] of moves) console.log(`${file} is now ${target}`);

const entries = move(baseline, moves);
const raised = raisedCounts(entries, limits);
if (raised.length > 0 && behind) throw new Error(mergeFirst);
for (const { file, rule, allowed } of raised) {
  const rules = entries.get(file);
  if (allowed > 0) rules?.set(rule, allowed);
  else rules?.delete(rule);
  if (rules?.size === 0) entries.delete(file);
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
  // ESLint keeps the entries of files it no longer finds.
  const linted = new Set(results.map(({ file }) => file));
  const kept = Object.entries(pruned).filter(([file]) => linted.has(file));
  // As ESLint writes it.
  writeFileSync(join(root, baselinePath), JSON.stringify(Object.fromEntries(kept), null, 2));
} finally {
  rmSync(directory, { recursive: true });
}
