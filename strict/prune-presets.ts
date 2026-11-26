// Writes the baselines of `bun run strict:presets` as the check wants them: per file and rule what each tool finds,
// no more than the default branch allows, at today's paths. It never raises a count above what the default branch
// allows, so a new problem stays a failure.
// Usage: bun run strict:presets:prune
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { compareBaselines, formatBaseline, mergeFirst, readBaseline, step } from "./baseline.ts";
import { runPresets } from "./presets.ts";
import { root, writeDenoTypes } from "./process.ts";
import { counted } from "./tools.ts";

if (process.argv.length > 2) {
  console.error("bun run strict:presets:prune takes no arguments: it always prunes every baseline");
  process.exit(2);
}

const presets = runPresets(writeDenoTypes());
// Every tool must run before any baseline is written.
const [comparisons, ...found] = await Promise.all([
  compareBaselines(presets.map(({ baseline }) => baseline)),
  ...presets.map(({ name, problems }) =>
    problems.catch((error: unknown) => {
      throw new Error(`${name} could not run: ${String(error)}`);
    }),
  ),
]);
const written = presets.map(({ baseline }, index) => {
  const [comparison, problems] = [comparisons[index], found[index]];
  if (comparison === undefined || problems === undefined) throw new Error(`no comparison for ${baseline}`);
  const { pruned, raised } = step(comparison, readBaseline(baseline), counted(problems));
  // The default branch lowered what this branch has not merged.
  if (raised.length > 0 && comparison.behind) throw new Error(mergeFirst);
  return [baseline, formatBaseline(pruned)] as const;
});
for (const [baseline, text] of written) writeFileSync(join(root, baseline), text);
