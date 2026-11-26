// ESLint on the whole repo with the baseline, as the check runs it.
// Usage: pnpm lint
import { baselinePath, exceededCounts, neverAllowedCounts, printBaseline, readBaseline, staleCounts } from "./baseline.ts";
import { eslint } from "./eslint.ts";
import { writeDenoTypes } from "./process.ts";

if (process.argv.length > 2) {
  console.error("pnpm lint takes no arguments: it always checks the whole repo");
  process.exit(2);
}

const baseline = readBaseline();
await writeDenoTypes();
const results = await eslint(baselinePath);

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
printBaseline(neverAllowed, stale, exceeded);
process.exitCode = problems > 0 || neverAllowed.length > 0 || stale.length > 0 ? 1 : 0;
