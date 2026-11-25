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
  move,
  raisedCounts,
  readBaseline,
} from "./baseline.ts";
import { eslint } from "./eslint.ts";
import { readIfPresent, root, writeDenoTypes } from "./process.ts";

if (process.argv.length > 2) throw new Error("pnpm strict:prune takes no arguments");

const baseline = readBaseline();
const { limits, behind, renamed } = await compareWithDefaultBranch();

// An entry that fits a path still in use may be that of the file now there.
const queue = [...baseline.keys()].filter(
  (file) => !isPresent(file) || raisedCounts(baseline, limits).some((excess) => excess.file === file),
);
const moves = new Map<string, string>();
for (const file of queue) {
  const target = renamed.get(file);
  if (target === undefined || moves.has(file)) continue;
  moves.set(file, target);
  // The entry in the way moves on too.
  if (baseline.has(target)) queue.push(target);
}
for (const [file, target] of moves) if (baseline.has(target) && !moves.has(target)) moves.delete(file);

const entries = move(baseline, moves);
const raised = raisedCounts(entries, limits);
for (const [file, target] of moves) {
  const excesses = raised.filter((excess) => excess.file === target);
  if (excesses.length > 0 && behind) throw new Error(mergeFirst);
  for (const { rule, allowed } of excesses) {
    if (allowed > 0) entries.get(target)?.set(rule, allowed);
    else entries.get(target)?.delete(rule);
  }
  if (entries.get(target)?.size === 0) entries.delete(target);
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
