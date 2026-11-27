// ESLint on the whole repo with the baseline, compared with the default branch, as the check runs it.
// A renamed file keeps its counts without an edit to the baseline; bun run strict:prune records the move.
// Usage: bun run lint
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  allowedCounts,
  compareWithDefaultBranch,
  exceededCounts,
  formatBaseline,
  neverAllowedCounts,
  printBaseline,
  readBaseline,
  staleCounts,
  step,
  type Counts,
} from "./baseline.ts";
import { eslint, found } from "./eslint.ts";
import { writeDenoTypes } from "./process.ts";

if (process.argv.length > 2) {
  console.error("bun run lint takes no arguments: it always checks the whole repo");
  process.exit(2);
}

const baseline = readBaseline();
const [comparison, denoTypes] = await Promise.allSettled([compareWithDefaultBranch(), writeDenoTypes()]);
if (denoTypes.status === "rejected") throw denoTypes.reason;
// Without the default branch nothing says what is allowed, so ESLint gets the baseline as it is.
const allowed = comparison.status === "fulfilled" ? allowedCounts(comparison.value, baseline) : baseline;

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
const results = await lintWith(allowed);

let problems = 0;
for (const { file, messages } of results) {
  for (const { ruleId, message, line, column } of messages) {
    problems += 1;
    const place = line === undefined ? file : [file, line, column ?? 1].join(":");
    console.log(`${place}  ${ruleId ?? "eslint"}  ${message.replaceAll(/\s+/g, " ")}`);
  }
}

const neverAllowed = neverAllowedCounts(baseline);
console.log(`\nESLint: ${String(problems)} problems the baseline does not cover`);
if (comparison.status === "rejected") {
  const counts = found(results);
  printBaseline({ neverAllowed, stale: staleCounts(baseline, counts), raised: [], exceeded: exceededCounts(baseline, counts) });
  console.log(`\nThe baseline could not be compared with the default branch: ${String(comparison.reason)}`);
  process.exitCode = 1;
} else {
  const counts = step(comparison.value, baseline, found(results));
  printBaseline({ neverAllowed, ...counts }, comparison.value.behind);
  const failed = [counts.stale, counts.raised, counts.low, counts.unneeded, counts.overListed, neverAllowed].some((excesses) => excesses.length > 0);
  process.exitCode = problems > 0 || failed ? 1 : 0;
}
