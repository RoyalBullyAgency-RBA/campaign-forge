// ESLint on the whole repo with the baseline, compared with the default branch, as the check runs it.
// A renamed file keeps its counts here without an edit to the baseline; pnpm strict:prune records the move.
// Usage: pnpm lint
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  compareWithDefaultBranch,
  exceededCounts,
  formatBaseline,
  neverAllowedCounts,
  printBaseline,
  raisedCounts,
  readBaseline,
  staleCounts,
  withRenames,
} from "./baseline.ts";
import { eslint } from "./eslint.ts";
import { writeDenoTypes } from "./process.ts";

if (process.argv.length > 2) {
  console.error("pnpm lint takes no arguments: it always checks the whole repo");
  process.exit(2);
}

const baseline = readBaseline();
const [comparison, denoTypes] = await Promise.allSettled([compareWithDefaultBranch(baseline), writeDenoTypes()]);
if (denoTypes.status === "rejected") throw denoTypes.reason;
// Without the default branch nothing says where a file went, so ESLint gets the baseline as it is.
const { moved, allowed } =
  comparison.status === "fulfilled" ? withRenames(baseline, comparison.value) : { moved: baseline, allowed: baseline };

/** ESLint gets a copy, so the check never writes the baseline. */
async function lintWith(counts: typeof allowed) {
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
const stale = staleCounts(allowed, results);
const exceeded = exceededCounts(allowed, results);
console.log(`\nESLint: ${String(problems)} problems the baseline does not cover`);
if (comparison.status === "rejected") {
  printBaseline({ neverAllowed, stale, raised: [], exceeded });
  console.log(`\nThe baseline could not be compared with the default branch: ${String(comparison.reason)}`);
  process.exitCode = 1;
} else {
  const { limits, behind } = comparison.value;
  // Before the cap, so that a rename cannot hide a raise.
  const raised = raisedCounts(moved, limits);
  printBaseline({ neverAllowed, stale, raised, exceeded }, behind);
  const failed = problems > 0 || neverAllowed.length > 0 || stale.length > 0 || raised.length > 0;
  process.exitCode = failed ? 1 : 0;
}
