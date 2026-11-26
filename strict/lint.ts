// ESLint on the whole repo with the baseline, compared with the default branch, as the check runs it.
// A renamed file keeps its counts without an edit to the baseline; pnpm strict:prune records the move.
// Usage: pnpm lint
import {
  allowedCounts,
  compareWithDefaultBranch,
  countsOf,
  neverAllowedCounts,
  printBaseline,
  pruneCommand,
  readEntries,
  step,
  uncompared,
} from "./baseline.ts";
import { eslintWith, found } from "./eslint.ts";
import { writeDenoTypes } from "./process.ts";

if (process.argv.length > 2) {
  console.error("pnpm lint takes no arguments: it always checks the whole repo");
  process.exit(2);
}

const entries = readEntries();
const [comparison, denoTypes] = await Promise.allSettled([compareWithDefaultBranch(entries), writeDenoTypes()]);
if (denoTypes.status === "rejected") throw denoTypes.reason;
// Without the default branch nothing says what is allowed or where a file went, so ESLint gets the baseline as it is.
const compared = comparison.status === "fulfilled" ? comparison.value : uncompared(entries);
const { results } = await eslintWith(allowedCounts(compared.ceiling, compared.committed));

let problems = 0;
for (const { file, messages } of results) {
  for (const { ruleId, message, line, column } of messages) {
    problems += 1;
    const place = line === undefined ? file : [file, line, column ?? 1].join(":");
    console.log(`${place}  ${ruleId ?? "eslint"}  ${message.replaceAll(/\s+/g, " ")}`);
  }
}

const neverAllowed = neverAllowedCounts(countsOf(entries));
const { raised, stale, exceeded } = step(compared, found(results));
console.log(`\nESLint: ${String(problems)} problems the baseline does not cover`);
if (comparison.status === "rejected") {
  printBaseline({ neverAllowed, stale, raised: [], exceeded });
  console.log(`\nThe baseline could not be compared with the default branch: ${String(comparison.reason)}`);
  process.exitCode = 1;
} else {
  const { unrecorded, replaced, behind } = compared;
  if (unrecorded.size > 0) {
    console.log(`\nBaseline entries read at their file's new path until ${pruneCommand} records them:`);
    for (const [before, after] of unrecorded) console.log(`${before} is now ${after}`);
  }
  if (replaced.length > 0) {
    console.log(`\nBaseline entries of files that another file replaced, which allow nothing, until ${pruneCommand} removes them:`);
    for (const key of replaced) console.log(key);
  }
  printBaseline({ neverAllowed, stale, raised, exceeded }, behind);
  const failed = problems > 0 || neverAllowed.length > 0 || stale.length > 0 || raised.length > 0;
  process.exitCode = failed ? 1 : 0;
}
