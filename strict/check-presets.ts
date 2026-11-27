// tsc, deno check, deno lint and dependency-cruiser with their strict presets, each against its baseline compared with
// the default branch, as the check runs them. The baselines work as ESLint's does in `bun run lint`: a count above
// what is allowed fails, a new file starts at zero, a renamed file keeps its counts, and the check never writes them.
// Usage: bun run strict:presets
import {
  compareBaselines,
  exceededCounts,
  mergeFirst,
  overListedTitle,
  printExcess,
  readBaseline,
  staleCounts,
  step,
  type Comparison,
  type Counts,
  unneededTitle,
  type Excess,
} from "./baseline.ts";
import { presetsPrune, runPresets } from "./presets.ts";
import { writeDenoTypes } from "./process.ts";
import { counted, type Problem } from "./tools.ts";

if (process.argv.length > 2) {
  console.error("bun run strict:presets takes no arguments: it always checks the whole repo");
  process.exit(2);
}

const denoTypes = writeDenoTypes();
const presets = runPresets(denoTypes);
const [comparisons, ...results] = await Promise.allSettled([
  compareBaselines(presets.map(({ baseline }) => baseline)),
  ...presets.map(({ problems }) => problems),
]);

const lists: Record<"stale" | "low" | "raised" | "unneeded" | "overListed" | "exceeded", Excess[]> = {
  stale: [],
  low: [],
  raised: [],
  unneeded: [],
  overListed: [],
  exceeded: [],
};
const summary: string[] = [];
const broken: string[] = [];
let behind = false;

for (const [index, { name, baseline: file }] of presets.entries()) {
  const result = results[index];
  let committed: Counts;
  try {
    committed = readBaseline(file);
  } catch (error) {
    broken.push(`${name}: ${String(error)}`);
    continue;
  }
  if (result === undefined || result.status === "rejected") {
    const reason = String(result?.reason);
    console.log(`\n${name} could not run: ${reason}`);
    broken.push(`${name} could not run: ${reason.split("\n").slice(0, 3).join(" ")}`);
    continue;
  }
  const problems: Problem[] = result.value;
  const found = counted(problems);
  const named = (excesses: Excess[]) => excesses.map((excess) => ({ ...excess, rule: `${name} ${excess.rule}` }));
  let exceeded: Excess[];
  if (comparisons.status === "rejected") {
    exceeded = exceededCounts(committed, found);
    lists.stale.push(...named(staleCounts(committed, found)));
  } else {
    const comparison: Comparison | undefined = comparisons.value[index];
    if (comparison === undefined) throw new Error(`no comparison for ${file}`);
    behind = comparison.behind;
    const counts = step(comparison, committed, found);
    exceeded = counts.exceeded;
    lists.stale.push(...named(counts.stale));
    lists.low.push(...named(counts.low));
    lists.raised.push(...named(counts.raised));
    lists.unneeded.push(...named(counts.unneeded));
    lists.overListed.push(...named(counts.overListed));
  }
  lists.exceeded.push(...named(exceeded));
  // Every problem in a file and rule above its count, since the tools cannot say which of them is new.
  const over = new Set(exceeded.map(({ file: path, rule }) => `${path}\0${rule}`));
  for (const { files, line, column, rule, message } of problems) {
    if (!over.has(`${files[0]}\0${rule}`)) continue;
    const place = line === undefined ? files[0] : [files[0], line, column ?? 1].join(":");
    console.log(`${place}  ${name}  ${rule}  ${message.replaceAll(/\s+/g, " ")}`);
  }
  summary.push(`${name}: ${String(problems.length)} problems, ${String(exceeded.length)} counts above ${file}`);
}

console.log(`\n${summary.join("\n")}`);
for (const line of broken) console.log(line);
const prune = `run ${presetsPrune}`;
printExcess(`Fewer problems than the baseline allows: ${prune}`, lists.stale, 6);
printExcess(`Baseline below the problems found, within what the default branch allows: ${prune}`, lists.low, 4);
printExcess(unneededTitle, lists.unneeded, 3);
printExcess(overListedTitle, lists.overListed, 3);
printExcess(`Baseline raised above what the default branch allows: ${behind ? mergeFirst : prune}`, lists.raised, 6);
printExcess("More problems than the baseline allows", lists.exceeded, 15);
if (comparisons.status === "rejected") {
  console.log(`\nThe baselines could not be compared with the default branch: ${String(comparisons.reason)}`);
}
const failed = Object.values(lists).some((excesses) => excesses.length > 0);
process.exitCode = failed || broken.length > 0 || comparisons.status === "rejected" ? 1 : 0;
