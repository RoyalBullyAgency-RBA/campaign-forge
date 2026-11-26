// ESLint on the whole repo with the baseline, compared with the default branch, as the check runs it.
// A renamed file keeps its counts without an edit to the baseline; pnpm strict:prune records the move.
// Usage: pnpm lint
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  allowedCounts,
  compareWithDefaultBranch,
  formatBaseline,
  neverAllowedCounts,
  printBaseline,
  pruneCommand,
  readBaseline,
  step,
  type Counts,
} from "./baseline.ts";
import { eslint, found } from "./eslint.ts";
import { writeDenoTypes } from "./process.ts";

if (process.argv.length > 2) {
  console.error("pnpm lint takes no arguments: it always checks the whole repo");
  process.exit(2);
}

const baseline = readBaseline();
const [comparison, denoTypes] = await Promise.allSettled([compareWithDefaultBranch(baseline), writeDenoTypes()]);
if (denoTypes.status === "rejected") throw denoTypes.reason;
// Without the default branch nothing says what is allowed or where a file went, so ESLint gets the baseline as it is.
const { ceiling, committed } =
  comparison.status === "fulfilled" ? comparison.value : { ceiling: undefined, committed: baseline };

/** ESLint gets a copy, so the check never writes the baseline. */
async function lintWith(counts: Counts) {
  const directory = mkdtempSync(join(tmpdir(), "strict-"));
  try {
    const copy = join(directory, "baseline.json");
    writeFileSync(copy, formatBaseline(counts));
    return await eslint(copy);
  } finally {
    rmSync(directory, { recursive: true });
  }
}
const results = await lintWith(allowedCounts(ceiling, committed));

let problems = 0;
for (const { file, messages } of results) {
  for (const { ruleId, message, line, column } of messages) {
    problems += 1;
    const place = line === undefined ? file : [file, line, column ?? 1].join(":");
    console.log(`${place}  ${ruleId ?? "eslint"}  ${message.replaceAll(/\s+/g, " ")}`);
  }
}

const neverAllowed = neverAllowedCounts(baseline);
const { raised, stale, exceeded } = step(ceiling, committed, found(results));
console.log(`\nESLint: ${String(problems)} problems the baseline does not cover`);
if (comparison.status === "rejected") {
  printBaseline({ neverAllowed, stale, raised: [], exceeded });
  console.log(`\nThe baseline could not be compared with the default branch: ${String(comparison.reason)}`);
  process.exitCode = 1;
} else {
  const { unrecorded, behind } = comparison.value;
  if (unrecorded.size > 0) {
    console.log(`\nBaseline entries read at their file's new path until ${pruneCommand} records them:`);
    for (const [before, after] of unrecorded) console.log(`${before} is now ${after}`);
  }
  printBaseline({ neverAllowed, stale, raised, exceeded }, behind);
  const failed = problems > 0 || neverAllowed.length > 0 || stale.length > 0 || raised.length > 0;
  process.exitCode = failed ? 1 : 0;
}
