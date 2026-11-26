// ESLint on the whole repo with the baseline, compared with the default branch, as the check runs it.
// Usage: bun run lint
import {
  baselinePath,
  compareWithDefaultBranch,
  exceededCounts,
  neverAllowedCounts,
  printBaseline,
  raisedCounts,
  readBaseline,
  staleCounts,
} from "./baseline.ts";
import { eslint } from "./eslint.ts";
import { writeDenoTypes } from "./process.ts";

if (process.argv.length > 2) {
  console.error("bun run lint takes no arguments: it always checks the whole repo");
  process.exit(2);
}

const baseline = readBaseline();
const [comparison, linted] = await Promise.allSettled([
  compareWithDefaultBranch(),
  writeDenoTypes().then(() => eslint(baselinePath)),
]);
if (linted.status === "rejected") throw linted.reason;
const results = linted.value;

let problems = 0;
for (const { file, messages } of results) {
  for (const { ruleId, message, line, column } of messages) {
    problems += 1;
    const place = line === undefined ? file : [file, line, column ?? 1].join(":");
    console.log(`${place}  ${ruleId ?? "eslint"}  ${message.replaceAll(/\s+/g, " ")}`);
  }
}

const neverAllowed = neverAllowedCounts(baseline);
const stale = staleCounts(baseline, results);
const exceeded = exceededCounts(baseline, results);
console.log(`\nESLint: ${String(problems)} problems the baseline does not cover`);
if (comparison.status === "rejected") {
  printBaseline({ neverAllowed, stale, raised: [], exceeded });
  console.log(`\nThe baseline could not be compared with the default branch: ${String(comparison.reason)}`);
  process.exitCode = 1;
} else {
  const { limits, behind } = comparison.value;
  const raised = raisedCounts(baseline, limits);
  printBaseline({ neverAllowed, stale, raised, exceeded }, behind);
  const failed = problems > 0 || neverAllowed.length > 0 || stale.length > 0 || raised.length > 0;
  process.exitCode = failed ? 1 : 0;
}
